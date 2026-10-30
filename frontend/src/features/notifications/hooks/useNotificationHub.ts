import { useEffect, useEffectEvent } from "react";
import { useNavigate } from "react-router-dom";
import { HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { useAuth } from "@/features/auth/AuthContext";
import { getAccessToken } from "@/shared/api/client";
import type { NotificationItem } from "@/features/notifications/types";
import {
  isSafeInternalRoute,
  isSafeExternalUrl,
} from "../utils/notificationHelpers";

const INITIAL_RETRY_DELAYS_MS = [2000, 5000, 10000];

export function useNotificationHub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userId = user?.id;

  // Read the latest router callback without restarting the socket on navigation.
  const receiveNotification = useEffectEvent(
    (notification: NotificationItem) => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.info(notification.title, {
        description: notification.content || undefined,
        action: notification.linkUrl
          ? {
              label: "View",
              onClick: () => {
                if (isSafeInternalRoute(notification.linkUrl)) {
                  navigate(notification.linkUrl);
                } else if (isSafeExternalUrl(notification.linkUrl)) {
                  window.open(notification.linkUrl, "_blank", "noopener,noreferrer");
                }
              },
            }
          : undefined,
        duration: 6000,
      });
    },
  );

  useEffect(() => {
    if (userId === undefined) return;
    let disposed = false;
    let retryAttempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connection = new HubConnectionBuilder()
      .withUrl("/hubs/notifications", {
        accessTokenFactory: () => getAccessToken() || "",
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build();

    connection.on("ReceiveNotification", (notification: NotificationItem) => {
      if (!disposed) receiveNotification(notification);
    });

    // Messages sent while the socket was down are never replayed by SignalR;
    // refetch the list after reconnecting so the badge cannot stay stale.
    connection.onreconnected(() => {
      if (!disposed) {
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      }
    });

    const tryStart = async () => {
      if (disposed || connection.state !== HubConnectionState.Disconnected) return;
      try {
        await connection.start();
        retryAttempt = 0;
      } catch (err) {
        if (disposed) return;
        console.warn("SignalR NotificationHub connection failed:", err);
        if (retryAttempt < INITIAL_RETRY_DELAYS_MS.length) {
          const delay = INITIAL_RETRY_DELAYS_MS[retryAttempt++];
          retryTimer = setTimeout(() => {
            void tryStart();
          }, delay);
        }
      }
    };

    void tryStart();

    // Re-sync unread count when user switches back to the tab, and retry connection if disconnected
    const handleVisibilityOrOnline = () => {
      if (disposed) return;
      if (document.visibilityState === "visible") {
        void queryClient.invalidateQueries({
          queryKey: ["notifications", "unread-count"],
        });
        if (connection.state === HubConnectionState.Disconnected) {
          retryAttempt = 0;
          void tryStart();
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrOnline);
    window.addEventListener("online", handleVisibilityOrOnline);

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", handleVisibilityOrOnline);
      window.removeEventListener("online", handleVisibilityOrOnline);
      // stop() also cancels Connecting/Reconnecting. StrictMode can clean up
      // before start() resolves; checking only Connected leaks that first socket.
      void connection.stop().catch((error: unknown) => {
        console.warn("SignalR NotificationHub cleanup failed:", error);
      });
    };
  }, [queryClient, userId]);
}
