import type { QueryClient } from "@tanstack/react-query";

export const coordinatorQueryKeys = {
  all: ["coordinator"] as const,
  programs: {
    all: ["coordinator", "programs"] as const,
    overview: ["coordinator", "programs", "operations-overview"] as const,
    list: (filters: readonly unknown[]) =>
      ["coordinator", "programs", "list", ...filters] as const,
    detail: (id: number) => ["coordinator", "programs", "detail", id] as const,
  },
  courses: {
    all: ["coordinator", "courses"] as const,
    list: (filters: readonly unknown[]) =>
      ["coordinator", "courses", "list", ...filters] as const,
    detail: (id: number) => ["coordinator", "courses", "detail", id] as const,
    sessions: (id: number, filters: readonly unknown[]) =>
      ["coordinator", "courses", "detail", id, "sessions", ...filters] as const,
  },
  classes: {
    all: ["coordinator", "classes"] as const,
    list: (filters: readonly unknown[]) =>
      ["coordinator", "classes", "list", ...filters] as const,
    detail: (id: number) => ["coordinator", "classes", "detail", id] as const,
    sessions: (id: number, filters: readonly unknown[]) =>
      ["coordinator", "classes", "detail", id, "sessions", ...filters] as const,
    mentors: (classId?: number) =>
      [
        "coordinator",
        "classes",
        "available-mentors",
        classId ?? "new",
      ] as const,
  },
} as const;

/** Class/session changes affect the directory, parent summaries and timetable. */
export async function invalidateAcademicOperations(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: ["sessions"] }),
  ]);
}
