import type { NotificationCategory } from "../types";

/**
 * Query keys for notification data. Every key below `all` carries the user id,
 * so a late cache write from a previous session can never land in the cache
 * the next signed-in user reads. Invalidate or reset with `all` to cover every
 * user and view.
 */
export const notificationKeys = {
  all: ["notifications"] as const,
  forUser: (userId: number) => ["notifications", userId] as const,
  unreadCount: (userId: number) =>
    ["notifications", userId, "unread-count"] as const,
  popover: (userId: number, filter: "unread" | "all" = "all") =>
    ["notifications", userId, "popover", filter] as const,
  list: (
    userId: number,
    category: NotificationCategory,
    unreadOnly: boolean,
    pageNumber: number,
  ) =>
    [
      "notifications",
      userId,
      "list",
      category,
      unreadOnly,
      pageNumber,
    ] as const,
};
