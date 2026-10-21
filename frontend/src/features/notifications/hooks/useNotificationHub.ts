import { useEffect, useEffectEvent } from "react";
import { useNavigate } from "react-router-dom";
import { HubConnectionBuilder, LogLevel } from "@microsoft/signalr";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { useAuth } from "@/features/auth/AuthContext";
import { getAccessToken } from "@/shared/api/client";
import type { NotificationItem } from "@/features/notifications/types";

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
                if (notification.linkUrl?.startsWith("http")) {
                  window.open(notification.linkUrl, "_blank");
                } else if (notification.linkUrl) {
                  navigate(notification.linkUrl);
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

    connection.start().catch((err) => {
      if (!disposed)
        console.warn("SignalR NotificationHub connection failed:", err);
    });

    return () => {
      disposed = true;
      // stop() also cancels Connecting/Reconnecting. StrictMode can clean up
      // before start() resolves; checking only Connected leaks that first socket.
      void connection.stop().catch((error: unknown) => {
        console.warn("SignalR NotificationHub cleanup failed:", error);
      });
    };
  }, [queryClient, userId]);
}
