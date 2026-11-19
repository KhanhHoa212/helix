import { translate } from "@/shared/i18n/config";
import {
  Bell,
  BookOpen,
  Calendar,
  CalendarX,
  Clock,
  FileText,
  FileX,
  FolderDown,
  Inbox,
  Award,
  UserCheck,
} from "lucide-react";
import type { ReactNode } from "react";
import type { NotificationType } from "../types";

export function getNotificationIcon(
  type: NotificationType,
  size = 18,
): ReactNode {
  switch (type) {
    case "Enrollment":
      return <BookOpen className="text-emerald-600" size={size} />;
    case "GradeReturned":
      return <Award className="text-amber-600" size={size} />;
    case "NewAssignment":
      return <FileText className="text-brand-600" size={size} />;
    case "DeadlineReminder":
      return <Clock className="text-rose-600" size={size} />;
    case "SessionChanged":
      return <Calendar className="text-amber-600" size={size} />;
    case "SessionCancelled":
      return <CalendarX className="text-rose-600" size={size} />;
    case "SubmissionReceived":
      return <Inbox className="text-indigo-600" size={size} />;
    case "MaterialAdded":
      return <FolderDown className="text-teal-600" size={size} />;
    case "MentorAssigned":
      return <UserCheck className="text-sky-600" size={size} />;
    case "AssignmentScheduleFailed":
      return <FileX className="text-orange-600" size={size} />;
    case "System":
    default:
      return <Bell className="text-blue-600" size={size} />;
  }
}

export function getNotificationBadgeStyle(type: NotificationType): string {
  switch (type) {
    case "Enrollment":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "GradeReturned":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "NewAssignment":
      return "bg-brand-50 text-brand-700 border-brand-200";
    case "DeadlineReminder":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "SessionChanged":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "SessionCancelled":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "SubmissionReceived":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "MaterialAdded":
      return "bg-teal-50 text-teal-700 border-teal-200";
    case "MentorAssigned":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "AssignmentScheduleFailed":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "System":
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

export function getNotificationTypeLabel(type: NotificationType): string {
  switch (type) {
    case "Enrollment":
      return translate("notifications:types.enrollment");
    case "GradeReturned":
      return translate("notifications:types.gradeReturned");
    case "NewAssignment":
      return translate("notifications:types.assignment");
    case "DeadlineReminder":
      return translate("notifications:types.reminder");
    case "SessionChanged":
      return translate("notifications:types.scheduleUpdate");
    case "SessionCancelled":
      return translate("notifications:types.sessionCancelled");
    case "SubmissionReceived":
      return translate("notifications:types.submission");
    case "MaterialAdded":
      return translate("notifications:types.material");
    case "MentorAssigned":
      return translate("notifications:types.mentorAssigned");
    case "AssignmentScheduleFailed":
      return translate("notifications:types.assignmentScheduleFailed");
    case "System":
    default:
      return translate("notifications:types.system");
  }
}

/**
 * Validates whether a path is a safe internal application route.
 * Rejects protocol-relative URLs (//) and backslashes.
 */
export function isSafeInternalRoute(
  url: string | null | undefined,
): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  );
}

/**
 * Validates whether an absolute URL uses safe https: (or localhost http: in dev).
 * Explicitly rejects javascript:, data:, vbscript:, etc.
 */
export function isSafeExternalUrl(
  url: string | null | undefined,
): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
