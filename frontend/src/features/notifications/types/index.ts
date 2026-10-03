export type NotificationType =
  | "NewAssignment"
  | "GradeReturned"
  | "DeadlineReminder"
  | "Enrollment"
  | "System";

export type NotificationCategory = "all" | "classes" | "assignments" | "system";

export interface NotificationItem {
  id: number;
  type: NotificationType;
  title: string;
  content: string | null;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface GetNotificationsParams {
  category?: NotificationCategory;
  isRead?: boolean;
  pageNumber?: number;
  pageSize?: number;
}

export interface UnreadNotificationCountDto {
  count: number;
}
