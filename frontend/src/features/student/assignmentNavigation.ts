import type { Assignment } from "@/features/assignments/types";

export function studentSlotPath(classId: number, sessionId: number) {
  return `/student/classes/${classId}/sessions/${sessionId}`;
}

// Unlinked legacy assignments stay accessible; new session work opens in its slot.
export function studentAssignmentEntry(assignment: Assignment) {
  return assignment.sessionId
    ? studentSlotPath(assignment.classId, assignment.sessionId)
    : `/student/assignments/${assignment.id}${assignment.hasInteractiveExercise ? "/exercise" : ""}`;
}
