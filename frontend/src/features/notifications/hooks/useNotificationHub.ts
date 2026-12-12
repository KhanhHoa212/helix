import { useEffect, useEffectEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  DefaultHttpClient,
  HttpError,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HttpRequest,
  type HttpResponse,
  type ILogger,
} from "@microsoft/signalr";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { useAuth } from "@/features/auth/AuthContext";
import { getFreshAccessToken } from "@/shared/api/client";
import { translate } from "@/shared/i18n/config";
import type { NotificationItem } from "@/features/notifications/types";
import { notificationKeys } from "../api/notificationKeys";
import { isSafeInternalRoute } from "../utils/notificationHelpers";
import {
  applyClassMessage,
  refetchClassMessages,
  type ClassMessageRealtimePayload,
} from "@/features/class-messages/realtime/classMessageRealtime";
import { showClassMessageAlert } from "@/features/class-messages/realtime/showClassMessageAlert";

// Retries after the first start() fails or automatic reconnect gives up. They
// never stop while the page is visible and online: after the ramp the delay
// stays at the cap. Jitter keeps every open tab from retrying in lockstep when
// the server comes back.
const RETRY_DELAYS_MS = [2000, 5000, 10000, 30000];
const MAX_RETRY_DELAY_MS = 60_000;
const RETRY_JITTER_RATIO = 0.2;
const SESSIONS_REVOKED_REFRESH_DELAY_MS = 2000;

function retryDelayMs(attempt: number): number {
  const base = RETRY_DELAYS_MS[attempt] ?? MAX_RETRY_DELAY_MS;
  return Math.round(base * (1 + Math.random() * RETRY_JITTER_RATIO));
}

/** Retries pause while hidden or offline; visibilitychange/online resume them. */
function canRetryNow(): boolean {
  return document.visibilityState === "visible" && navigator.onLine !== false;
}

// Custom logger to filter out benign lifecycle abort errors during React StrictMode or navigation
const notificationHubLogger: ILogger = {
  log(logLevel: LogLevel, message: string) {
    if (
      message.includes("The connection was stopped during negotiation") ||
      message.includes("Failed to start the HttpConnection before stop() was called")
    ) {
      return;
    }
    if (logLevel >= LogLevel.Warning) {
      if (logLevel === LogLevel.Error || logLevel === LogLevel.Critical) {
        console.error(`[SignalR] ${message}`);
      } else {
        console.warn(`[SignalR] ${message}`);
      }
    }
  },
};

/**
 * Reports a 401 from the hub's HTTP calls (negotiate). SignalR wraps negotiate
 * failures into a message-only error and never surfaces failed reconnect
 * attempts, so the status code is only observable at this layer.
 */
class UnauthorizedAwareHttpClient extends DefaultHttpClient {
  private readonly onUnauthorized: () => void;

  constructor(logger: ILogger, onUnauthorized: () => void) {
    super(logger);
    this.onUnauthorized = onUnauthorized;
  }

  override async send(request: HttpRequest): Promise<HttpResponse> {
    try {
      return await super.send(request);
    } catch (error) {
      if (error instanceof HttpError && error.statusCode === 401) {
        this.onUnauthorized();
      }
      throw error;
    }
  }
}

export function useNotificationHub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userId = user?.id;

  // Read the latest router callback without restarting the socket on navigation.
  const receiveNotification = useEffectEvent(
    (notification: NotificationItem) => {
      if (userId !== undefined) {
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.forUser(userId),
        });
      }
      // Only HELIX pages are offered as a destination (the server keeps only internal routes too).
      const linkUrl = notification.linkUrl;
      toast.info(notification.title, {
        description: notification.content || undefined,
        action: isSafeInternalRoute(linkUrl)
          ? {
              label: translate("notifications:view"),
              onClick: () => navigate(linkUrl),
            }
          : undefined,
        duration: 6000,
      });
    },
  );

  // Class chat arrives on its own channel: update the open conversation at once
  // and alert Messenger-style instead of adding an entry to the bell.
  const receiveClassMessage = useEffectEvent(
    (payload: ClassMessageRealtimePayload) => {
      if (applyClassMessage(queryClient, payload)) {
        showClassMessageAlert(payload, navigate);
      }
    },
  );

  useEffect(() => {
    if (userId === undefined) return;
    let disposed = false;
    let starting = false;
    let retryAttempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let startTimer: ReturnType<typeof setTimeout> | null = null;
    // Set when the server rejected the last token, so the next attempt
    // refreshes even if this device's clock still considers the token valid.
    let forceTokenRefresh = false;

    const connection = new HubConnectionBuilder()
      .withUrl("/hubs/notifications", {
        httpClient: new UnauthorizedAwareHttpClient(
          notificationHubLogger,
          () => {
            forceTokenRefresh = true;
          },
        ),
        // Reconnects can happen long after the 15-minute access token expired
        // (idle tab, network drop, server restart, or the server closing the
        // socket when the token expires). Refresh instead of replaying it.
        accessTokenFactory: () => {
          const forceRefresh = forceTokenRefresh;
          forceTokenRefresh = false;
          return getFreshAccessToken({ forceRefresh });
        },
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(notificationHubLogger)
      .build();

    connection.on("ReceiveNotification", (notification: NotificationItem) => {
      if (!disposed) receiveNotification(notification);
    });

    connection.on(
      "ReceiveClassMessage",
      (payload: ClassMessageRealtimePayload) => {
        if (!disposed && payload?.message) receiveClassMessage(payload);
      },
    );

    // The server revoked sessions of this account (password reset/change, sign-out of other
    // devices, deactivation, token-reuse detection). A revoked device fails this refresh and the
    // client's failure handler signs it out; a surviving device just gets a fresh access token.
    // Delayed slightly: when this very tab triggered the change, the HTTP response carrying its
    // renewed refresh cookie may still be in flight, and refreshing with the old cookie would
    // wrongly end this device's session.
    connection.on("SessionsRevoked", () => {
      if (disposed) return;
      setTimeout(() => {
        if (disposed) return;
        void getFreshAccessToken({ forceRefresh: true }).catch(() => undefined);
      }, SESSIONS_REVOKED_REFRESH_DELAY_MS);
    });

    const refetchNotifications = () => {
      void queryClient.invalidateQueries({
        queryKey: notificationKeys.forUser(userId),
      });
    };

    // Messages sent while the socket was down are never replayed by SignalR;
    // refetch the list after reconnecting so the badge cannot stay stale.
    connection.onreconnected(() => {
      if (disposed) return;
      refetchNotifications();
      refetchClassMessages(queryClient);
    });

    const clearRetryTimer = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    };

    // At most one pending retry. While hidden or offline nothing is scheduled;
    // handleVisibilityOrOnline starts again when the page can connect.
    const scheduleRetry = () => {
      if (disposed) return;
      clearRetryTimer();
      if (!canRetryNow()) return;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void tryStart();
      }, retryDelayMs(retryAttempt++));
    };

    const tryStart = async () => {
      // `starting` stops a timer, visibilitychange and online from racing two
      // start() calls on the same connection.
      if (
        disposed ||
        starting ||
        connection.state !== HubConnectionState.Disconnected
      ) {
        return;
      }
      starting = true;
      try {
        await connection.start();
        retryAttempt = 0;
      } catch (err) {
        if (disposed) return;
        const isAbort =
          err instanceof Error &&
          (err.name === "AbortError" ||
            err.message.includes("stopped during negotiation"));
        if (isAbort) return;

        console.warn("SignalR NotificationHub connection failed:", err);
        scheduleRetry();
      } finally {
        starting = false;
      }
    };

    // Fires once automatic reconnect gives up, or when the server closes the
    // socket (e.g. its access token expired). A failed start() never reaches
    // onclose, so this cannot re-enter itself.
    connection.onclose(() => {
      if (disposed) return;
      retryAttempt = 0;
      scheduleRetry();
      refetchNotifications();
      refetchClassMessages(queryClient);
    });

    // Defer start by a tick to allow React StrictMode double-mount to settle
    // without triggering an aborted in-flight negotiation.
    startTimer = setTimeout(() => {
      if (!disposed) {
        void tryStart();
      }
    }, 0);

    // Re-sync the unread count when the tab becomes visible, and resume
    // connecting right away (the retry loop pauses while hidden or offline).
    const handleVisibilityOrOnline = () => {
      if (disposed) return;
      if (document.visibilityState !== "visible") {
        clearRetryTimer();
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: notificationKeys.unreadCount(userId),
      });
      if (connection.state === HubConnectionState.Disconnected) {
        clearRetryTimer();
        retryAttempt = 0;
        void tryStart();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrOnline);
    window.addEventListener("online", handleVisibilityOrOnline);

    return () => {
      disposed = true;
      if (startTimer) clearTimeout(startTimer);
      clearRetryTimer();
      document.removeEventListener("visibilitychange", handleVisibilityOrOnline);
      window.removeEventListener("online", handleVisibilityOrOnline);
      // stop() also cancels Connecting/Reconnecting. StrictMode can clean up
      // before start() resolves; checking only Connected leaks that first socket.
      void connection.stop().catch((error: unknown) => {
        if (
          error instanceof Error &&
          (error.name === "AbortError" ||
            error.message.includes("stopped during negotiation"))
        ) {
          return;
        }
        console.warn("SignalR NotificationHub cleanup failed:", error);
      });
    };
  }, [queryClient, userId]);
}
