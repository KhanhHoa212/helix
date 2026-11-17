import type { HopeSchoolStudentPlacement } from "./types";
import { translate } from "@/shared/i18n/config";

export function hopeAccountStatus(value: string): string {
  if (value === "Pending") return translate("hopeRep:accountPending");
  const keys = {
    Active: "common:status.active",
    Inactive: "common:status.inactive",
  } as const;
  const key = keys[value as keyof typeof keys];
  return typeof key === "string" ? translate(key) : value;
}
export function hopeProgramStatus(value: string): string {
  const keys = {
    Draft: "common:status.draft",
    Active: "common:status.active",
    Completed: "common:status.completed",
    Archived: "common:status.archived",
  } as const;
  const key = keys[value as keyof typeof keys];
  return typeof key === "string" ? translate(key) : value;
}
export function hopeClassStatus(value: string): string {
  const keys = {
    Upcoming: "common:status.upcoming",
    InProgress: "common:status.inProgress",
    Completed: "common:status.completed",
  } as const;
  const key = keys[value as keyof typeof keys];
  return typeof key === "string" ? translate(key) : value;
}
export function hopeCourseLevel(value: string): string {
  const keys = {
    Beginner: "academic:level.Beginner",
    Elementary: "academic:level.Elementary",
    Intermediate: "academic:level.Intermediate",
  } as const;
  const key = keys[value as keyof typeof keys];
  return typeof key === "string" ? translate(key) : value;
}

/** One student can have several current classes in a course. Do not show unrelated classes. */
export function hopeCoursePlacements(
  placements: HopeSchoolStudentPlacement[] | undefined,
  courseId: number,
) {
  return (placements ?? []).filter(
    (placement) => placement.courseId === courseId,
  );
}
