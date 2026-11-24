import { useState } from "react";
import { ChevronDown, ChevronRight, ClipboardList, Clock } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDateTime } from "@/shared/utils/date";
import { Badge } from "@/components/ui";
import type { HopeSessionAssignment } from "../../types";
import { assignmentStyle } from "../report/statusStyles";

/** One assignment with its per-student results. `lessonLabel` and `studentCount` are for the class-wide list. */
export function AssignmentCard({
  assignment,
  lessonLabel,
  studentCount,
}: {
  assignment: HopeSessionAssignment;
  lessonLabel?: string;
  studentCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const total = studentCount ?? assignment.results.length;

  return (
    <li className="overflow-hidden rounded-xl border border-line">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50/60"
      >
        <span className="mt-0.5 text-ink-subtle">
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold text-ink">
            {assignment.title}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            {lessonLabel ? (
              <span className="font-semibold text-brand-700">
                {lessonLabel}
              </span>
            ) : null}
            <span>
              {assignment.kind === "Exercise"
                ? tr("hopeRep:kindExercise")
                : tr("hopeRep:kindSubmission")}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock size={11} />
              {tr("hopeRep:assignmentDeadline", {
                time: formatDateTime(assignment.deadline),
              })}
            </span>
            <span>
              {tr("hopeRep:maxScore", {
                score: formatNumber(assignment.maxScore),
              })}
            </span>
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-ink tabular-nums">
          {tr("hopeRep:submittedOf", {
            submitted: assignment.submittedCount,
            total,
          })}
        </span>
      </button>
      {open ? (
        <div className="relative overflow-x-auto border-t border-line">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              <tr>
                <th scope="col" className="px-4 py-2">
                  {tr("hopeRep:student")}
                </th>
                <th scope="col" className="px-4 py-2">
                  {tr("hopeRep:submissionStatus")}
                </th>
                <th scope="col" className="px-4 py-2">
                  {tr("hopeRep:score")}
                </th>
                <th scope="col" className="px-4 py-2">
                  {tr("hopeRep:mentorFeedback")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {assignment.results.map((r) => {
                const style = assignmentStyle[r.status];
                const graded = r.status === "Graded" || r.status === "Returned";
                return (
                  <tr key={r.studentId} className="align-top">
                    <td className="px-4 py-2.5">
                      <span className="block truncate font-semibold text-ink">
                        {r.fullName}
                      </span>
                      {r.submittedAt ? (
                        <span className="text-[11px] text-ink-subtle">
                          {tr("hopeRep:assignmentSubmittedAt", {
                            time: formatDateTime(r.submittedAt),
                          })}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={style.tone}>{tr(style.key)}</Badge>
                    </td>
                    <td className="px-4 py-2.5 font-bold text-ink tabular-nums">
                      {r.score !== null ? (
                        tr("hopeRep:assignmentScore", {
                          score: formatNumber(r.score),
                          max: formatNumber(assignment.maxScore),
                        })
                      ) : graded ? (
                        <span className="text-[11px] font-normal italic text-ink-subtle">
                          {tr("hopeRep:scoreNotReleasedShort")}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-ink-muted">
                      {r.feedback ? (
                        <span className="whitespace-pre-line">
                          {r.feedback}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </li>
  );
}

/** Assignments given in this lesson with every student's result, read-only. */
export default function SessionAssignmentsPanel({
  assignments,
}: {
  assignments: HopeSessionAssignment[];
}) {
  if (assignments.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-ink-subtle">
        <ClipboardList size={22} />
        {tr("hopeRep:noLessonAssignments")}
      </div>
    );
  return (
    <ul className="space-y-3">
      {assignments.map((a) => (
        <AssignmentCard key={a.assignmentId} assignment={a} />
      ))}
    </ul>
  );
}
