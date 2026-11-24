import { Calendar, Clock, FileCheck } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import { mentorText } from "@/features/mentor/i18n";
import { formatDateTime } from "@/shared/utils/date";
import type { Assignment } from "@/features/assignments/types";

/** One assignment, read-only: skill, status, lesson, deadline, score and submission progress. */
export default function AdminAssignmentCard({
  assignment,
}: {
  assignment: Assignment;
}) {
  const submissionCount = assignment.submissionCount ?? 0;
  const pendingCount = assignment.pendingGradingCount ?? 0;

  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-line/90 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-brand-100 bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-800">
          {assignment.skillAreaName || mentorText("general")}
        </span>
        <StatusBadge status={assignment.status} />
        {assignment.sessionId ? (
          <span className="flex items-center gap-1 rounded border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
            <Calendar className="h-3 w-3" aria-hidden />
            {assignment.sessionTitle ||
              mentorText("sessionNumber", { number: assignment.sessionId })}
          </span>
        ) : null}
      </div>
      <h3 className="break-words text-base font-bold text-ink">
        {assignment.title}
      </h3>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="flex items-center gap-1">
          <Clock
            className={`h-3.5 w-3.5 ${assignment.isPastDue ? "text-red-600" : "text-ink-muted"}`}
            aria-hidden
          />
          <span
            className={assignment.isPastDue ? "font-semibold text-red-700" : ""}
          >
            {mentorText("deadline2")} {formatDateTime(assignment.deadline)}
          </span>
        </span>
        <span className="flex items-center gap-1 font-medium">
          <FileCheck className="h-3.5 w-3.5" aria-hidden />
          {mentorText("maxScore2")} {assignment.maxScore} {mentorText("pts")}
        </span>
        {submissionCount > 0 ? (
          <span className="rounded border border-brand-100 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
            {submissionCount} {mentorText("submissions")}
          </span>
        ) : null}
        {assignment.status === "Published" && pendingCount > 0 ? (
          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
            {mentorText("resultsAwaitingGrade", { count: pendingCount })}
          </span>
        ) : null}
      </div>
    </li>
  );
}
