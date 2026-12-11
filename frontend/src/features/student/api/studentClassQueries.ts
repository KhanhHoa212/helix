import type { QueryClient } from "@tanstack/react-query";

import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Assignment } from "@/features/assignments/types";
import type { SessionMaterial } from "@/features/materials/types";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import { collectPagedItems } from "@/shared/api/collectPagedItems";

/**
 * Shared cache keys across My Courses, Overview, Class Entry, Session Workspace,
 * Materials, Assignment Detail, and Interactive Exercise screens so switching
 * between student views reuses already-loaded data without redundant waterfalls.
 */
export const studentClassKeys = {
  myCourses: (userId?: number) =>
    ["student", "my-courses", userId ?? "me"] as const,
  sessions: (classId: number) =>
    ["student", "class-sessions", classId] as const,
  tasks: (classId: number) => ["student", "class-tasks", classId] as const,
  materials: (classId: number) =>
    ["student", "class-materials", classId] as const,
  assignment: (assignmentId: number) =>
    ["student", "assignment", assignmentId] as const,
  assignmentAttachments: (assignmentId: number) =>
    ["student", "assignment-attachments", assignmentId] as const,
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
 * Loads every attached material across all non-cancelled sessions of a class
 * in one batched request and seeds per-session caches so clicking between
 * sessions or opening the Materials tab is instant.
 */
export async function loadClassMaterials(
  classId: number,
  queryClient: QueryClient,
  signal: AbortSignal,
): Promise<Map<number, SessionMaterial[]>> {
  const rows = await sessionsApi.classMaterials(classId, { signal });
  const grouped = new Map<number, SessionMaterial[]>();
  for (const row of rows) {
    const entry: SessionMaterial = {
      material: row.material,
      displayOrder: row.displayOrder,
      attachedAt: row.attachedAt,
      isPostSession: row.isPostSession,
    };
    const bucket = grouped.get(row.sessionId);
    if (bucket) bucket.push(entry);
    else grouped.set(row.sessionId, [entry]);
  }
  const now = Date.now();
  for (const [sessionId, items] of grouped) {
    queryClient.setQueryData(["session-materials", sessionId], items, {
      updatedAt: now,
    });
  }
  return grouped;
}

/**
 * Finds an assignment already present in the TanStack Query cache (e.g. from
 * ClassCoursework or MyCourses) so AssignmentDetailPage / ExercisePage /
 * GradeFeedbackPage render instantly without waiting on a cold roundtrip.
 */
export function findCachedAssignment(
  queryClient: QueryClient,
  assignmentId: number,
): { data: Assignment; updatedAt: number } | null {
  const directKey = studentClassKeys.assignment(assignmentId);
  const directState = queryClient.getQueryState<Assignment>(directKey);
  if (directState?.data) {
    return {
      data: directState.data,
      updatedAt: directState.dataUpdatedAt || Date.now(),
    };
  }

  const taskQueries = queryClient.getQueriesData<Assignment[]>({
    queryKey: ["student", "class-tasks"],
  });
  for (const [key, list] of taskQueries) {
    const match = list?.find((item) => item.id === assignmentId);
    if (match) {
      const state = queryClient.getQueryState<Assignment[]>(key);
      return {
        data: match,
        updatedAt: state?.dataUpdatedAt || Date.now(),
      };
    }
  }
  return null;
}

/**
 * Keeps My Courses, class task lists, and single-assignment caches aligned
 * after submitting or withdrawing an assignment.
 */
export function invalidateAssignmentCaches(
  queryClient: QueryClient,
  assignmentId: number,
  classId?: number,
) {
  void queryClient.invalidateQueries({
    queryKey: studentClassKeys.assignment(assignmentId),
  });
  void queryClient.invalidateQueries({
    queryKey: ["student-assignment-context", assignmentId],
  });
  if (classId) {
    void queryClient.invalidateQueries({
      queryKey: studentClassKeys.tasks(classId),
    });
  } else {
    void queryClient.invalidateQueries({
      queryKey: ["student", "class-tasks"],
    });
  }
  void queryClient.invalidateQueries({
    queryKey: ["student", "my-courses"],
  });
}

/**
 * The overview and My Courses pages already hold every session and assignment
 * the student can see. Store them per class, stamped with the time they were
 * loaded, so opening a class or an assignment is instant.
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
    const existingSessions = queryClient.getQueryState(sessionKey);
    if (
      !existingSessions?.data ||
      (existingSessions.dataUpdatedAt ?? 0) < loadedAt
    ) {
      queryClient.setQueryData(
        sessionKey,
        sessions.filter((s) => s.classId === classId),
        { updatedAt: loadedAt },
      );
    }
    const taskKey = studentClassKeys.tasks(classId);
    const existingTasks = queryClient.getQueryState(taskKey);
    if (!existingTasks?.data || (existingTasks.dataUpdatedAt ?? 0) < loadedAt) {
      queryClient.setQueryData(
        taskKey,
        assignments.filter((a) => a.classId === classId),
        { updatedAt: loadedAt },
      );
    }
  }
}
