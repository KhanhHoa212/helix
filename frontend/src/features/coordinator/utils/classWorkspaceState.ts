import type { ClassDetail } from "@/features/coordinator/types";

export type ClassSettingsSection =
  | "period"
  | "mentor"
  | "schedule"
  | "sessions";

/** Presentation state only. Server capabilities remain authoritative for mutations. */
export function getClassWorkspaceState(detail: ClassDetail) {
  const closedReason =
    detail.status === "Archived"
      ? "This class is archived."
      : detail.status === "Completed"
        ? "This class is completed."
        : detail.courseStatus === "Archived"
          ? "The parent course is archived."
          : detail.programStatus === "Archived"
            ? "The parent program is archived."
            : detail.programStatus === "Completed"
              ? "The parent program is completed."
              : null;
  const closed = closedReason !== null;
  const started = detail.hasDeliveryStarted || detail.status === "InProgress";
  const hasPeriod =
    Boolean(detail.startDate && detail.endDate) && detail.periodValid !== false;
  const hasMentor = Boolean(detail.mentor) && detail.mentorAvailable !== false;
  // Legacy text is not a structured template accepted by Generate Sessions.
  const hasTemplate = Boolean(detail.scheduleSlots?.length);
  const hasSessions = detail.nonCancelledSessionsCount > 0;
  // A weekly template is not mandatory when actual sessions were added individually.
  const nextSection: ClassSettingsSection | null = !hasPeriod
    ? "period"
    : !hasMentor
      ? "mentor"
      : !hasSessions
        ? hasTemplate
          ? "sessions"
          : "schedule"
        : null;
  return {
    closed,
    closedReason,
    started,
    hasPeriod,
    hasMentor,
    hasTemplate,
    hasSessions,
    nextSection,
    context: closed ? "history" : started ? "delivery" : "preparation",
    draftProgram: detail.programStatus === "Draft",
    canEditTemplate: !closed && !started && (hasPeriod || hasSessions),
    canAssignMentor: !closed && !started && detail.canReassignMentor,
    canGenerate:
      !closed &&
      !started &&
      hasPeriod &&
      hasMentor &&
      hasTemplate &&
      detail.canGenerateSessions,
  } as const;
}
