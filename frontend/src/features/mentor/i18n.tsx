import type en from "@/shared/i18n/locales/en.json";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";

import {
  formatUiMessage,
  type UiError,
  type UiMessage,
} from "@/shared/i18n/message";

export type MentorCopyKey = keyof typeof en.mentor;
type Values = Record<string, string | number>;

/** Resolve copy at render time; keep authored names, answers and API values intact. */
export function mentorText(key: MentorCopyKey, values?: Values): string {
  return translate(`mentor:${key}`, values);
}

export function mentorMessage(key: MentorCopyKey, values?: Values): UiMessage {
  return { key: `mentor:${key}`, values };
}

export function mentorStatus(
  value: string | null | undefined,
  attendance = false,
): string {
  if (!value) return "—";
  if (value === "PastDue") return mentorText("pastDue");
  if (value === "Graded") return mentorText("graded");
  if (value === "Late" && !attendance) return mentorText("late");
  const keys = {
    Draft: "draft",
    Published: "published",
    Closed: "closed",
    Upcoming: "upcoming",
    Done: "completed",
    Completed: "completed",
    InProgress: "inProgress",
    Cancelled: "cancelled",
    Submitted: "submitted",
    Returned: "returned",
    Present: "present",
    Absent: "absent",
    Late: "late",
    Excused: "excused",
    Unknown: "unknown",
  } as const;
  const key = keys[value as keyof typeof keys];
  return typeof key === "string" ? translate(`common:status.${key}`) : value;
}

export function formatMentorMessage(
  value: UiError | string | undefined,
): string {
  if (typeof value === "string") return value;
  const message = formatUiMessage(value);
  if (!value || !("fieldErrors" in value)) return message;
  return [
    ...new Set(
      [message, ...Object.values(value.fieldErrors).flat()]
        .flatMap((text) => text.split(/\r?\n/))
        .map((text) => text.trim())
        .filter(Boolean),
    ),
  ].join("\n");
}

export interface MentorFeedback {
  tone: "success" | "danger" | "warning" | "info";
  text: UiError | string;
}

/** Toast content keeps reacting after its originating form has closed. */
export function MentorNotice({ message }: { message: UiError | string }) {
  useTranslation("mentor");
  return <>{formatMentorMessage(message)}</>;
}
