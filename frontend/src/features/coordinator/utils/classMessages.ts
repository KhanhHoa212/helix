import { translate } from "@/shared/i18n/config";
import type { ClassClosedReason } from "@/features/coordinator/utils/classWorkspaceState";
import type { ClassNavigatorNotice } from "@/features/coordinator/utils/classNavigatorNotice";

const noticeKeys = {
  checking: "academic:classNav.notice.checking",
  outside: "academic:classNav.notice.outside",
  unavailable: "academic:classNav.notice.unavailable",
} as const;

export function classNavigatorMessage(notice: ClassNavigatorNotice): string {
  return notice ? translate(noticeKeys[notice]) : "";
}

/** A code carries the reason; English sentences never act as translation keys. */
export function classClosureMessage(reason: ClassClosedReason | null): string {
  return reason ? translate(`academic:classWorkspace.closed.${reason}`) : "";
}

const settingsKeys = {
  Set: "Set",
  Assigned: "Assigned",
  Saved: "Saved",
  Created: "Created",
  "Not set": "NotSet",
  "Not assigned": "NotAssigned",
  "Needs review": "NeedsReview",
  Unavailable: "Unavailable",
  "Not scheduled": "NotScheduled",
  Locked: "Locked",
  Reference: "Reference",
  History: "History",
  "Individual edits": "IndividualEdits",
} as const;

/** The raw status continues to determine badge color and capabilities. */
export function classSettingsStatus(status: string): string {
  const key = settingsKeys[status as keyof typeof settingsKeys];
  return key ? translate(`academic:classSettings.state.${key}`) : status;
}

const enrollmentKeys = {
  Active: "academic:classStudents.enrollmentActive",
  Transferred: "academic:classStudents.transferred",
  Dropped: "academic:classStudents.dropped",
} as const;
export function enrollmentLabel(status: string): string {
  const key = enrollmentKeys[status as keyof typeof enrollmentKeys];
  return key ? translate(key) : status;
}

const accountKeys = {
  Active: "academic:classStudents.accountActive",
  Pending: "academic:classStudents.accountPending",
  Inactive: "academic:classStudents.accountInactive",
  Banned: "academic:classStudents.accountBanned",
} as const;
export function studentAccountLabel(status: string): string {
  const key = accountKeys[status as keyof typeof accountKeys];
  return key ? translate(key) : status;
}

const weekdayKeys = {
  Sunday: "academic:classSchedule.weekdays.Sunday",
  Monday: "academic:classSchedule.weekdays.Monday",
  Tuesday: "academic:classSchedule.weekdays.Tuesday",
  Wednesday: "academic:classSchedule.weekdays.Wednesday",
  Thursday: "academic:classSchedule.weekdays.Thursday",
  Friday: "academic:classSchedule.weekdays.Friday",
  Saturday: "academic:classSchedule.weekdays.Saturday",
} as const;
export function classWeekdayLabel(day: string): string {
  const key = weekdayKeys[day as keyof typeof weekdayKeys];
  return key ? translate(key) : day;
}
