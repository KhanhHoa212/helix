import type { Course } from "@/features/coordinator/types";
import { translate as t } from "@/shared/i18n/config";

export function courseReadiness(
  course: Pick<
    Course,
    | "status"
    | "programStatus"
    | "classesCount"
    | "operationalClassesCount"
    | "classesMissingMentorCount"
    | "classesMissingScheduleCount"
  >,
) {
  const closed =
    course.status === "Archived" ||
    course.programStatus === "Completed" ||
    course.programStatus === "Archived";
  const preparing = course.programStatus === "Draft";
  const gaps = [
    course.classesMissingMentorCount > 0
      ? t("academic:readiness.mentor", {
          count: course.classesMissingMentorCount,
        })
      : "",
    course.classesMissingScheduleCount > 0
      ? t("academic:readiness.schedule", {
          count: course.classesMissingScheduleCount,
        })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const hasGaps = !closed && Boolean(gaps);
  return {
    closed,
    preparing,
    hasGaps,
    text: closed
      ? t("academic:readiness.closed")
      : course.classesCount === 0
        ? t("academic:readiness.noClasses")
        : course.operationalClassesCount === 0
          ? t("academic:readiness.noOperational")
          : hasGaps
            ? preparing
              ? t("academic:readiness.preparation", { gaps })
              : gaps
            : t("academic:readiness.none"),
  };
}
