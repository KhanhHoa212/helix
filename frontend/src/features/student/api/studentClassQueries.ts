import type { QueryClient } from "@tanstack/react-query";

import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Assignment } from "@/features/assignments/types";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import { collectPagedItems } from "@/shared/api/collectPagedItems";

/**
 * One cache entry per class for its sessions and its assignments, shared by the overview, the class entry
 * redirect and the session workspace, so opening a class does not load the same lists again.
 */
export const studentClassKeys = {
  sessions: (classId: number) => ["student", "class-sessions", classId] as const,
  tasks: (classId: number) => ["student", "class-tasks", classId] as const,
};

export function loadClassSessions(classId: number, signal: AbortSignal) {
  return collectPagedItems((pageNumber) =>
    sessionsApi.list(
      { classId, pageNumber, pageSize: 100, excludeCancelled: true },
      { signal },
    ),
  );
}

export function loadClassTasks(classId: number, signal: AbortSignal) {
  return collectPagedItems((pageNumber) =>
    assignmentsApi.list({ classId, pageNumber, pageSize: 100 }, { signal }),
  );
}

/**
 * The overview already holds every session and assignment the student can see. Store them per class, stamped
 * with the time they were loaded, so the normal stale time still decides when a class page refreshes them.
 */
export function seedClassCaches(
  queryClient: QueryClient,
  sessions: Session[],
  assignments: Assignment[],
  loadedAt: number,
) {
  const classIds = new Set([
    ...sessions.map((s) => s.classId),
    ...assignments.map((a) => a.classId),
  ]);
  for (const classId of classIds) {
    const sessionKey = studentClassKeys.sessions(classId);
    if (!queryClient.getQueryData(sessionKey))
      queryClient.setQueryData(
        sessionKey,
        sessions.filter((s) => s.classId === classId),
        { updatedAt: loadedAt },
      );
    const taskKey = studentClassKeys.tasks(classId);
    if (!queryClient.getQueryData(taskKey))
      queryClient.setQueryData(
        taskKey,
        assignments.filter((a) => a.classId === classId),
        { updatedAt: loadedAt },
      );
  }
}
