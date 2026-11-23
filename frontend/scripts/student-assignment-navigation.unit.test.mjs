import { test } from "node:test";
import assert from "node:assert/strict";
import {
  studentAssignmentEntry,
  studentSlotPath,
} from "../src/features/student/assignmentNavigation.ts";

test("linked quizzes and file assignments open their authoritative class slot", () => {
  for (const hasInteractiveExercise of [true, false]) {
    assert.equal(
      studentAssignmentEntry({
        id: 11,
        classId: 2,
        sessionId: 31,
        hasInteractiveExercise,
      }),
      "/student/classes/2/sessions/31",
    );
  }
  assert.equal(studentSlotPath(7, 8), "/student/classes/7/sessions/8");
});

test("legacy unlinked assignments keep working without inventing a slot", () => {
  assert.equal(
    studentAssignmentEntry({
      id: 11,
      classId: 2,
      sessionId: null,
      hasInteractiveExercise: true,
    }),
    "/student/assignments/11/exercise",
  );
  assert.equal(
    studentAssignmentEntry({
      id: 12,
      classId: 2,
      hasInteractiveExercise: false,
    }),
    "/student/assignments/12",
  );
});
