import type { Assignment } from "@/features/assignments/types";

// Match CreateSubmission's attempt limit; a withdrawn attempt still counts.
export function fileSubmissionState(assignment: Assignment, now = Date.now()) {
  const latest = assignment.currentSubmission;
  const current = latest?.status !== "NotSubmitted" ? latest : null;
  const maxAttempts = assignment.allowResubmission
    ? 1 + assignment.maxResubmissionCount
    : 1;
  const remainingAttempts = Math.max(
    0,
    maxAttempts - (latest?.attemptNumber ?? 0),
  );
  const isPastDue =
    assignment.isPastDue || now >= Date.parse(assignment.deadline);
  const accepting = assignment.status === "Published" && !isPastDue;
  return {
    current,
    maxAttempts,
    remainingAttempts,
    isPastDue,
    canSubmit: accepting && !current && remainingAttempts > 0,
    canWithdraw:
      accepting &&
      remainingAttempts > 0 &&
      Boolean(current && ["Submitted", "Late"].includes(current.status)),
  };
}
