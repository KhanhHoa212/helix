import { test } from "node:test";
import assert from "node:assert/strict";
import { fileSubmissionState } from "../src/features/student/fileSubmissionState.ts";

const assignment = {
  status: "Published",
  deadline: "2030-10-27T16:59:00Z",
  isPastDue: false,
  allowResubmission: true,
  maxResubmissionCount: 2,
};
const now = Date.parse("2030-10-20T00:00:00Z");

test("new and withdrawn file work can use only remaining attempts", () => {
  assert.equal(fileSubmissionState(assignment, now).canSubmit, true);
  const withdrawn = fileSubmissionState(
    {
      ...assignment,
      currentSubmission: { status: "NotSubmitted", attemptNumber: 1 },
    },
    now,
  );
  assert.equal(withdrawn.current, null);
  assert.equal(withdrawn.canSubmit, true);
  assert.equal(withdrawn.remainingAttempts, 2);
  assert.equal(withdrawn.maxAttempts, 3);
  assert.equal(
    fileSubmissionState(
      {
        ...assignment,
        currentSubmission: { status: "NotSubmitted", attemptNumber: 3 },
      },
      now,
    ).canSubmit,
    false,
  );
});

test("withdraw to replace never offers an impossible replacement", () => {
  for (const status of ["Submitted", "Late"]) {
    const currentSubmission = { status, attemptNumber: 1 };
    assert.equal(
      fileSubmissionState({ ...assignment, currentSubmission }, now)
        .canWithdraw,
      true,
    );
    assert.equal(
      fileSubmissionState(
        { ...assignment, currentSubmission, allowResubmission: false },
        now,
      ).canWithdraw,
      false,
    );
    assert.equal(
      fileSubmissionState(
        {
          ...assignment,
          currentSubmission: { ...currentSubmission, attemptNumber: 3 },
        },
        now,
      ).canWithdraw,
      false,
    );
  }
  for (const status of ["Graded", "Returned", "NotSubmitted"]) {
    assert.equal(
      fileSubmissionState(
        { ...assignment, currentSubmission: { status, attemptNumber: 1 } },
        now,
      ).canWithdraw,
      false,
    );
  }
});

test("closed assignments and the exact deadline block submission and withdrawal", () => {
  for (const changes of [
    { status: "Closed" },
    { status: "Draft" },
    { isPastDue: true },
    { deadline: new Date(now).toISOString() },
  ]) {
    assert.equal(
      fileSubmissionState({ ...assignment, ...changes }, now).canSubmit,
      false,
    );
    assert.equal(
      fileSubmissionState(
        {
          ...assignment,
          ...changes,
          currentSubmission: { status: "Submitted", attemptNumber: 1 },
        },
        now,
      ).canWithdraw,
      false,
    );
  }
});
