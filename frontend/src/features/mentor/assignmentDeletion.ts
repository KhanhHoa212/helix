import { translate } from "@/shared/i18n/config";
import { mentorText } from "@/features/mentor/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Assignment } from "@/features/assignments/types";

/** Students whose work a delete would erase (latest attempt, excluding "not submitted"). */
export const submittedStudents = (
  assignment: Pick<Assignment, "submissionCount">,
) => Math.max(0, assignment.submissionCount ?? 0);

/** Confirmation copy that states how many students' submissions and grades are lost. */
export function assignmentDeleteWarning(
  assignment: Pick<Assignment, "submissionCount">,
): { message: string; question?: string } {
  const count = submittedStudents(assignment);
  return count > 0
    ? {
        // Pluralized key (deleteHasSubmissions_one/_other); not a MentorCopyKey itself.
        message: translate("mentor:deleteHasSubmissions", { count }),
        question: mentorText("deleteHasSubmissionsQuestion"),
      }
    : { message: mentorText("deleteNoSubmissions") };
}

/** The server refused because the submitted-student count changed since it was shown. */
export const isSubmissionCountChanged = (error: unknown) =>
  normalizeApiError(error).code === "ASSIGNMENT_HAS_SUBMISSIONS";
