import type { ClassDetail, ClassRecord } from "@/features/coordinator/types";

/**
 * Resolves the truthful operational status of a class from real session counts,
 * matching Student's MyCoursesPage status derivation so a class with completed
 * sessions never displays as Upcoming.
 */
export function resolveClassDisplayStatus(
  cls: Pick<ClassRecord, "status" | "sessionsCount" | "upcomingSessionsCount">,
): string {
  if (cls.status === "Archived") return "Archived";
  const total = cls.sessionsCount ?? 0;
  const upcoming = cls.upcomingSessionsCount ?? 0;
  const completed = Math.max(0, total - upcoming);
  if (total > 0 && completed >= total) return "Completed";
  if (completed > 0) return "InProgress";
  return cls.status;
}

export function resolveClassDetailDisplayStatus(
  detail: Pick<
    ClassDetail,
    "status" | "completedSessionsCount" | "nonCancelledSessionsCount"
  >,
): string {
  if (detail.status === "Archived") return "Archived";
  const completed = detail.completedSessionsCount ?? 0;
  const total = detail.nonCancelledSessionsCount ?? 0;
  if (total > 0 && completed >= total) return "Completed";
  if (completed > 0) return "InProgress";
  return detail.status;
}
