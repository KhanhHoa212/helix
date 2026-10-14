import type { Course } from "@/features/coordinator/types";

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
      ? `${course.classesMissingMentorCount} mentor gap${course.classesMissingMentorCount === 1 ? "" : "s"}`
      : "",
    course.classesMissingScheduleCount > 0
      ? `${course.classesMissingScheduleCount} schedule gap${course.classesMissingScheduleCount === 1 ? "" : "s"}`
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
      ? "Delivery closed"
      : course.classesCount === 0
        ? "No classes yet"
        : course.operationalClassesCount === 0
          ? "No operational classes"
          : hasGaps
            ? `${preparing ? "Preparation: " : ""}${gaps}`
            : "No mentor/schedule gaps",
  };
}
