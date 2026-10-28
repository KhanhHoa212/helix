import { UiNotice } from "@/shared/i18n/message";
import { createElement, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { notificationsApi } from "../api/notificationsApi";
import type { NotificationItem } from "../types";
import {
  isSafeInternalRoute,
  isSafeExternalUrl,
} from "../utils/notificationHelpers";
import { toast } from "@/shared/utils/toast";

// Module-scoped FIFO queue to serialize mark-as-read mutations across all hook instances
let globalMutationQueue: Promise<unknown> = Promise.resolve();

export function useNotificationActions() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedNotification, setSelectedNotification] =
    useState<NotificationItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [markingId, setMarkingId] = useState<number | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const openDetail = (item: NotificationItem, autoMarkAsRead = true) => {
    setSelectedNotification(item);
    setIsDetailOpen(true);
    if (autoMarkAsRead && !item.isRead) {
      void markAsRead(item);
    }
  };

  const closeDetail = () => {
    setIsDetailOpen(false);
    setSelectedNotification(null);
  };

  const markAsRead = (item: NotificationItem): Promise<boolean> => {
    if (item.isRead) return Promise.resolve(true);

    const runMutation = async (): Promise<boolean> => {
      setMarkingId(item.id);

      // 1. Snapshot previous unread count and queries data for full rollback
      const previousUnreadCount = queryClient.getQueryData<number>([
        "notifications",
        "unread-count",
      ]);
      const previousQueries = queryClient.getQueriesData<unknown>({
        queryKey: ["notifications"],
      });

      // 2. Optimistically decrement unread count
      if (typeof previousUnreadCount === "number" && previousUnreadCount > 0) {
        queryClient.setQueryData(
          ["notifications", "unread-count"],
          Math.max(0, previousUnreadCount - 1),
        );
      }

      // 3. Optimistically mark item as read across all notification queries
      queryClient.setQueriesData<unknown>(
        { queryKey: ["notifications"] },
        (oldData: unknown) => {
          if (!oldData || typeof oldData !== "object") return oldData;
          const candidate = oldData as { items?: NotificationItem[] };
          if (!Array.isArray(candidate.items)) return oldData;

          return {
            ...candidate,
            items: candidate.items.map((n) =>
              n.id === item.id ? { ...n, isRead: true } : n,
            ),
          };
        },
      );

      // Also update selectedNotification state if it's currently open
      setSelectedNotification((prev) =>
        prev && prev.id === item.id ? { ...prev, isRead: true } : prev,
      );

      try {
        await notificationsApi.markAsRead(item.id);
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        return true;
      } catch {
        // 4. Rollback cache to exact snapshots on failure
        if (previousUnreadCount !== undefined) {
          queryClient.setQueryData(
            ["notifications", "unread-count"],
            previousUnreadCount,
          );
        }
        previousQueries.forEach(([qKey, qData]) => {
          queryClient.setQueryData(qKey, qData);
        });
        setSelectedNotification((prev) =>
          prev && prev.id === item.id ? { ...prev, isRead: false } : prev,
        );
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        toast.error(
          createElement(UiNotice, {
            message: { key: "notifications:markFailed" },
          }),
        );
        return false;
      } finally {
        setMarkingId(null);
      }
    };

    const nextPromise = globalMutationQueue.then(runMutation, runMutation);
    globalMutationQueue = nextPromise;
    return nextPromise;
  };

  const markAllAsRead = (): Promise<number> => {
    const runMutation = async (): Promise<number> => {
      setIsMarkingAll(true);
      const previousUnreadCount = queryClient.getQueryData<number>([
        "notifications",
        "unread-count",
      ]);
      const previousQueries = queryClient.getQueriesData<unknown>({
        queryKey: ["notifications"],
      });

      // Optimistic update
      queryClient.setQueryData(["notifications", "unread-count"], 0);
      queryClient.setQueriesData<unknown>(
        { queryKey: ["notifications"] },
        (oldData: unknown) => {
          if (!oldData || typeof oldData !== "object") return oldData;
          const candidate = oldData as { items?: NotificationItem[] };
          if (!Array.isArray(candidate.items)) return oldData;

          return {
            ...candidate,
            items: candidate.items.map((n) => ({ ...n, isRead: true })),
          };
        },
      );

      try {
        const count = await notificationsApi.markAllAsRead();
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        toast.success(
          createElement(UiNotice, {
            message:
              count > 0
                ? { key: "notifications:marked", values: { count } }
                : { key: "notifications:alreadyRead" },
          }),
        );
        return count;
      } catch {
        // Rollback
        if (previousUnreadCount !== undefined) {
          queryClient.setQueryData(
            ["notifications", "unread-count"],
            previousUnreadCount,
          );
        }
        previousQueries.forEach(([qKey, qData]) => {
          queryClient.setQueryData(qKey, qData);
        });
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        toast.error(
          createElement(UiNotice, {
            message: { key: "notifications:markAllFailed" },
          }),
        );
        return 0;
      } finally {
        setIsMarkingAll(false);
      }
    };

    const nextPromise = globalMutationQueue.then(runMutation, runMutation);
    globalMutationQueue = nextPromise;
    return nextPromise;
  };

  const handleNotificationClick = async (
    item: NotificationItem,
    onBeforeNavigate?: () => void,
  ) => {
    // 1. If it has a link, validate and navigate
    if (item.linkUrl) {
      if (isSafeInternalRoute(item.linkUrl)) {
        if (!item.isRead) {
          void markAsRead(item);
        }
        onBeforeNavigate?.();
        navigate(item.linkUrl);
        return;
      }
      if (isSafeExternalUrl(item.linkUrl)) {
        if (!item.isRead) {
          void markAsRead(item);
        }
        onBeforeNavigate?.();
        window.open(item.linkUrl, "_blank", "noopener,noreferrer");
        return;
      }

      // Unsafe link (e.g. javascript:, data:, or malformed) -> fallback to modal
      toast.warning(
        createElement(UiNotice, {
          message: { key: "notifications:invalidLink" },
        }),
      );
      onBeforeNavigate?.();
      openDetail(item);
      return;
    }

    // 2. No link attached: open detail modal (openDetail handles marking as read)
    onBeforeNavigate?.();
    openDetail(item);
  };

  return {
    selectedNotification,
    isDetailOpen,
    markingId,
    isMarkingAll,
    openDetail,
    closeDetail,
    markAsRead,
    markAllAsRead,
    handleNotificationClick,
  };
}
