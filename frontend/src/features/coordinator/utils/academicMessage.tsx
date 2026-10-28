import type { ParseKeys } from "i18next";
import { useTranslation } from "@/shared/i18n";
import { i18n } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { ApiError } from "@/shared/api/apiError";
import type { FeedbackMessage } from "@/shared/types/api";

/** Keep notification data independent of the language selected when it was created. */
export interface AcademicMessage {
  key: ParseKeys<"academic">;
  values?: Record<string, string | number>;
}

export interface AcademicFeedback extends Omit<FeedbackMessage, "text"> {
  text: AcademicMessage | ApiError;
}

export type AcademicError = AcademicMessage | ApiError | null;

export function formatAcademicMessage(
  message: AcademicMessage | ApiError | null | undefined,
): string {
  if (!message) return "";
  return "key" in message
    ? i18n.getFixedT(null, "academic")(message.key, message.values)
    : getErrorMessage(message);
}

/** A mounted toast follows language changes even after its source dialog closes. */
export function AcademicNotice({
  message,
}: {
  message: AcademicMessage | ApiError;
}) {
  useTranslation("academic");
  return <>{formatAcademicMessage(message)}</>;
}

const statusKeys = {
  Draft: "status.Draft",
  Active: "status.Active",
  Completed: "status.Completed",
  Archived: "status.Archived",
  Upcoming: "status.Upcoming",
  InProgress: "status.InProgress",
} as const;
const levelKeys = {
  Beginner: "level.Beginner",
  Elementary: "level.Elementary",
  Intermediate: "level.Intermediate",
} as const;

export function academicStatus(status: string): string {
  const key = statusKeys[status as keyof typeof statusKeys];
  return key ? formatAcademicMessage({ key }) : status;
}

export function academicLevel(level: string): string {
  const key = levelKeys[level as keyof typeof levelKeys];
  return key ? formatAcademicMessage({ key }) : level;
}
