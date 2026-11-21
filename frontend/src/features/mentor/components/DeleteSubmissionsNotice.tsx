import { AlertTriangle } from "lucide-react";
import type { Assignment } from "@/features/assignments/types";
import { assignmentDeleteWarning } from "@/features/mentor/assignmentDeletion";

/**
 * States, before a delete, how many students' submissions and grades will be lost.
 * Shown prominently when anyone has submitted; a quiet line otherwise.
 */
export function DeleteSubmissionsNotice({
  assignment,
}: {
  assignment: Pick<Assignment, "submissionCount">;
}) {
  const warning = assignmentDeleteWarning(assignment);
  if (!warning.question)
    return (
      <p className="mt-2 text-xs leading-5 text-ink-muted">{warning.message}</p>
    );
  return (
    <div
      role="alert"
      className="mt-3 flex gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-900"
    >
      <AlertTriangle
        className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
        aria-hidden="true"
      />
      <div>
        <p className="m-0 font-semibold">{warning.message}</p>
        <p className="m-0 mt-1">{warning.question}</p>
      </div>
    </div>
  );
}
