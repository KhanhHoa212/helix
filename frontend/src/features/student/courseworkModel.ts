import type { Assignment } from "@/features/assignments/types";

export function filterClassCoursework(
  tasks: Assignment[],
  filters: {
    scope: string;
    sessionId?: number;
    status: string;
    kind: string;
    skill: string;
    search: string;
  },
) {
  const query = filters.search.trim().toLocaleLowerCase();
  return tasks.filter((a) => {
    if (a.status === "Draft") return false;
    const submitted = Boolean(
      a.currentSubmission && a.currentSubmission.status !== "NotSubmitted",
    );
    const returned = a.currentSubmission?.status === "Returned";
    return (
      (filters.scope !== "session" || a.sessionId === filters.sessionId) &&
      (filters.kind === "all" ||
        (filters.kind === "online"
          ? a.hasInteractiveExercise
          : !a.hasInteractiveExercise)) &&
      (filters.skill === "all" || a.skillAreaName === filters.skill) &&
      (filters.status === "all" ||
        (filters.status === "graded"
          ? returned
          : filters.status === "submitted"
            ? submitted && !returned
            : filters.status === "overdue"
              ? !submitted && a.isPastDue
              : !submitted)) &&
      `${a.title} ${a.skillAreaName} ${a.sessionTitle ?? ""}`
        .toLocaleLowerCase()
        .includes(query)
    );
  });
}
