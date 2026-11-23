import type { ClassDetail } from "@/features/coordinator/types";

export type ClassSettingsSection =
  | "period"
  | "mentor"
  | "schedule"
  | "sessions";

export type ClassClosedReason =
  | "classArchived"
  | "classCompleted"
  | "courseArchived"
  | "programArchived"
  | "programCompleted";
const closedReasons: Record<ClassClosedReason, string> = {
  classArchived: "This class is archived.",
  classCompleted: "This class is completed.",
  courseArchived: "The parent course is archived.",
  programArchived: "The parent program is archived.",
  programCompleted: "The parent program is completed.",
};

/** Presentation state only. Server capabilities remain authoritative for mutations. */
export function getClassWorkspaceState(detail: ClassDetail) {
  const closedReasonCode: ClassClosedReason | null =
    detail.status === "Archived"
      ? "classArchived"
      : detail.status === "Completed"
        ? "classCompleted"
        : detail.courseStatus === "Archived"
          ? "courseArchived"
          : detail.programStatus === "Archived"
            ? "programArchived"
            : detail.programStatus === "Completed"
              ? "programCompleted"
              : null;
  const closedReason = closedReasonCode
    ? closedReasons[closedReasonCode]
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
    closedReasonCode,
    started,
    hasPeriod,
    hasMentor,
    hasTemplate,
    hasSessions,
    nextSection,
    context: closed ? "history" : started ? "delivery" : "preparation",
    draftProgram: detail.programStatus === "Draft",
    canEditTemplate: !closed && !started && (hasPeriod || hasSessions),
    // Server-authoritative: reassignment stays open while the class runs.
    canAssignMentor: !closed && detail.canReassignMentor,
    canGenerate:
      !closed &&
      !started &&
      hasPeriod &&
      hasMentor &&
      hasTemplate &&
      detail.canGenerateSessions,
  } as const;
}
