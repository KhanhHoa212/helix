import client from "@/shared/api/client";
import type { PagedResponse } from "@/shared/types/api";
import type {
  NotificationItem,
  GetNotificationsParams,
  UnreadNotificationCountDto,
} from "../types";

export const notificationsApi = {
  getNotifications: async (
    params: GetNotificationsParams = {}
  ): Promise<PagedResponse<NotificationItem>> => {
    const res = await client.get<PagedResponse<NotificationItem>>(
      "/notifications",
      { params }
    );
    return res.data;
  },

  getUnreadCount: async (): Promise<number> => {
    const res = await client.get<UnreadNotificationCountDto>(
      "/notifications/unread-count"
    );
    return res.data.count;
  },

  markAsRead: async (id: number): Promise<boolean> => {
    const res = await client.put<{ success: boolean }>(
      `/notifications/${id}/read`
    );
    return res.data.success;
  },

  markAllAsRead: async (): Promise<number> => {
    const res = await client.post<{ markedCount: number }>(
      "/notifications/mark-all-read"
    );
    return res.data.markedCount;
  },
};
