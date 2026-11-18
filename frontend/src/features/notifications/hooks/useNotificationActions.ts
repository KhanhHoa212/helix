import { UiNotice } from "@/shared/i18n/message";
import { createElement, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { getAuthSessionVersion } from "@/shared/api/client";
import { notificationsApi } from "../api/notificationsApi";
import { notificationKeys } from "../api/notificationKeys";
import type { NotificationItem } from "../types";
import {
  isSafeInternalRoute,
  isSafeExternalUrl,
} from "../utils/notificationHelpers";
import { toast } from "@/shared/utils/toast";

// Module-scoped FIFO queue to serialize mark-as-read mutations across all hook instances
let globalMutationQueue: Promise<unknown> = Promise.resolve();

type NotificationPage = { items: NotificationItem[] };

function isNotificationPage(data: unknown): data is NotificationPage {
  return (
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as { items?: unknown }).items)
  );
}

/** Sets isRead on the matching items of every cached list of one user. */
function setReadState(
  queryClient: QueryClient,
  userId: number,
  isRead: boolean,
  matches: (item: NotificationItem) => boolean,
) {
  queryClient.setQueriesData<unknown>(
    { queryKey: notificationKeys.forUser(userId) },
    (oldData: unknown) => {
      if (!isNotificationPage(oldData)) return oldData;
      return {
        ...oldData,
        items: oldData.items.map((n) => (matches(n) ? { ...n, isRead } : n)),
      };
    },
  );
}

/** Ids of the items currently cached as unread for one user. */
function cachedUnreadIds(queryClient: QueryClient, userId: number) {
  const ids = new Set<number>();
  for (const [, data] of queryClient.getQueriesData<unknown>({
    queryKey: notificationKeys.forUser(userId),
  })) {
    if (!isNotificationPage(data)) continue;
    for (const item of data.items) if (!item.isRead) ids.add(item.id);
  }
  return ids;
}

export function useNotificationActions() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;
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

  // Every cache write, toast and UI update below is gated on the auth session
  // that queued the mutation. Sign-out, sign-in and an account switch in
  // another tab all bump the session version and clear the cache; a request
  // that settles afterwards must not write the old account's data or messages
  // into the new session. The version is captured when the mutation is
  // queued, not when it runs, because the queue outlives sessions.
  const markAsRead = (item: NotificationItem): Promise<boolean> => {
    if (item.isRead || userId === undefined) return Promise.resolve(true);
    const sessionVersion = getAuthSessionVersion();
    const isSameSession = () => getAuthSessionVersion() === sessionVersion;
    const countKey = notificationKeys.unreadCount(userId);

    const runMutation = async (): Promise<boolean> => {
      if (!isSameSession()) return false;
      setMarkingId(item.id);

      // Optimistic update, reverted item by item on failure. No snapshot is
      // restored: that would also discard anything fetched in the meantime.
      const previousUnreadCount = queryClient.getQueryData<number>(countKey);
      const decremented =
        typeof previousUnreadCount === "number" && previousUnreadCount > 0;
      if (decremented) {
        queryClient.setQueryData<number>(countKey, (count) =>
          Math.max(0, (count ?? 1) - 1),
        );
      }
      setReadState(queryClient, userId, true, (n) => n.id === item.id);
      setSelectedNotification((prev) =>
        prev && prev.id === item.id ? { ...prev, isRead: true } : prev,
      );

      try {
        await notificationsApi.markAsRead(item.id);
        if (!isSameSession()) return false;
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.forUser(userId),
        });
        return true;
      } catch {
        if (!isSameSession()) return false;
        if (decremented) {
          queryClient.setQueryData<number>(countKey, (count) =>
            typeof count === "number" ? count + 1 : count,
          );
        }
        setReadState(queryClient, userId, false, (n) => n.id === item.id);
        setSelectedNotification((prev) =>
          prev && prev.id === item.id ? { ...prev, isRead: false } : prev,
        );
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.forUser(userId),
        });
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
    if (userId === undefined) return Promise.resolve(0);
    const sessionVersion = getAuthSessionVersion();
    const isSameSession = () => getAuthSessionVersion() === sessionVersion;
    const countKey = notificationKeys.unreadCount(userId);

    const runMutation = async (): Promise<number> => {
      if (!isSameSession()) return 0;
      setIsMarkingAll(true);

      // Remember only what this update changes, so a failure reverts exactly that.
      const previousUnreadCount = queryClient.getQueryData<number>(countKey);
      const unreadIds = cachedUnreadIds(queryClient, userId);
      queryClient.setQueryData(countKey, 0);
      setReadState(queryClient, userId, true, () => true);

      try {
        const count = await notificationsApi.markAllAsRead();
        if (!isSameSession()) return 0;
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.forUser(userId),
        });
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
        if (!isSameSession()) return 0;
        if (
          previousUnreadCount !== undefined &&
          queryClient.getQueryData<number>(countKey) === 0
        ) {
          queryClient.setQueryData(countKey, previousUnreadCount);
        }
        setReadState(queryClient, userId, false, (n) => unreadIds.has(n.id));
        void queryClient.invalidateQueries({
          queryKey: notificationKeys.forUser(userId),
        });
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
