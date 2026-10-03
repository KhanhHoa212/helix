import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  HubConnection,
  HubConnectionBuilder,
  LogLevel,
  HubConnectionState,
} from "@microsoft/signalr";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/AuthContext";
import { getAccessToken } from "@/shared/api/client";
import type { NotificationItem } from "../types";

export function useNotificationHub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const connectionRef = useRef<HubConnection | null>(null);

  useEffect(() => {
    if (!user) {
      if (connectionRef.current) {
        connectionRef.current.stop();
        connectionRef.current = null;
      }
      return;
    }

    const connection = new HubConnectionBuilder()
      .withUrl("/hubs/notifications", {
        accessTokenFactory: () => getAccessToken() || "",
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build();

    connectionRef.current = connection;

    connection.on("ReceiveNotification", (notification: NotificationItem) => {
      // Invalidate queries to instantly update unread badge and notification list
      queryClient.invalidateQueries({ queryKey: ["notifications"] });

      // Trigger instant interactive toast notification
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
    });

    connection.start().catch((err) => {
      console.warn("SignalR NotificationHub connection failed:", err);
    });

    return () => {
      if (connection.state === HubConnectionState.Connected) {
        connection.stop();
      }
      connectionRef.current = null;
    };
  }, [user, queryClient, navigate]);
}
