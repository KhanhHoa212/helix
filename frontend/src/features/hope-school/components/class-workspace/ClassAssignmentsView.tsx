import { ClipboardList } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import type { HopeClassAssignment } from "../../types";
import { AssignmentCard } from "./SessionAssignmentsPanel";
import ViewShell from "./ViewShell";

/** Class-wide assignments, read-only: expand one to see every student's status, score and feedback. */
export default function ClassAssignmentsView({
  assignments,
}: {
  assignments: HopeClassAssignment[];
}) {
  return (
    <ViewShell
      meta={tr("hopeRep:assignmentsCount", { count: assignments.length })}
      title={tr("hopeRep:classAssignmentsTitle")}
      description={tr("hopeRep:classAssignmentsIntro")}
    >
      {assignments.length === 0 ? (
        <div className="my-2 rounded-xl border border-line bg-surface p-4 text-center sm:p-6">
          <ClipboardList className="mx-auto mb-2 size-10 text-slate-300" />
          <div className="text-base font-semibold text-ink">
            {tr("hopeRep:noClassAssignments")}
          </div>
          <p className="mx-auto mt-1 max-w-sm text-xs text-ink-muted">
            {tr("hopeRep:noClassAssignmentsHelp")}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {assignments.map((a) => (
            <AssignmentCard
              key={a.assignmentId}
              assignment={a}
              studentCount={a.studentCount}
              lessonLabel={
                a.sessionNumber
                  ? tr("hopeRep:lessonNumber", { number: a.sessionNumber })
                  : tr("hopeRep:wholeClassGroup")
              }
            />
          ))}
        </ul>
      )}
    </ViewShell>
  );
}
