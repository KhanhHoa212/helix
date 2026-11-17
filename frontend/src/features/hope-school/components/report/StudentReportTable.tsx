import { translate as tr } from "@/shared/i18n/config";
import type { ReportStudentRow } from "../../types";
import StudentAvatar from "../StudentAvatar";
import { Rate, assignmentText } from "./reportParts";

export interface StudentRowActions {
  onOpen: (classId: number, studentId: number) => void;
  /** Hover/focus intent: warm the modal bundle and the student's data. */
  onPreview: (classId: number, studentId: number) => void;
}

/** "Hope" badge next to a student who came from a Hope School list. */
export function HopeBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
      {tr("hopeRep:hopeBadge")}
    </span>
  );
}

/**
 * Students of one class with attendance, the 20% absence allowance and submission.
 * Rows arrive already filtered; `flagged` is computed once per data change by the caller.
 */
export default function StudentReportTable({
  classId,
  rows,
  flagged,
  actions,
}: {
  classId: number;
  rows: ReportStudentRow[];
  flagged: ReadonlySet<number>;
  actions: StudentRowActions;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[680px] table-fixed text-left text-xs">
        <colgroup>
          <col className="w-[32%]" />
          <col className="w-[44%]" />
          <col className="w-[24%]" />
        </colgroup>
        <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
          <tr>
            <th scope="col" className="px-5 py-2.5">
              {tr("hopeRep:student")}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {tr("hopeRep:reportAttendanceRate")}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {tr("hopeRep:reportCompletionRate")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((s) => {
            const isFlagged = flagged.has(s.studentId);
            const preview = () => actions.onPreview(classId, s.studentId);
            return (
              <tr key={s.studentId} className="align-top hover:bg-slate-50/60">
                {/* A left accent marks flagged rows without tinting the whole table. */}
                <td
                  className={`border-l-[3px] px-5 py-3 ${isFlagged ? "border-l-rose-400" : "border-l-transparent"}`}
                >
                  <button
                    type="button"
                    onClick={() => actions.onOpen(classId, s.studentId)}
                    onMouseEnter={preview}
                    onFocus={preview}
                    title={tr("hopeRep:reportOpenStudent", {
                      name: s.fullName,
                    })}
                    className="group flex max-w-full items-center gap-2.5 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <StudentAvatar name={s.fullName} />
                    <span className="truncate text-sm font-semibold text-ink underline-offset-2 group-hover:text-brand-700 group-hover:underline">
                      {s.fullName}
                    </span>
                    {s.isHopeStudent ? <HopeBadge /> : null}
                  </button>
                </td>
                <td className="px-4 py-3 text-xs text-ink">
                  {(() => {
                    const { absent, present, late, excused } = s.attendance;
                    const totalSessions =
                      s.absence.expectedSessions > 0
                        ? s.absence.expectedSessions
                        : present +
                          late +
                          absent +
                          excused +
                          s.attendance.notRecorded;
                    const absentRate =
                      totalSessions === 0
                        ? 0
                        : Math.round((absent / totalSessions) * 100);
                    // Held lessons with no roll call; future lessons are not "unrecorded".
                    const remainingUnrecorded = s.attendance.notRecorded;
                    return (
                      <span
                        className={
                          absent > 0 ? "font-medium text-rose-700" : "text-ink"
                        }
                      >
                        {tr("hopeRep:attendanceSummaryFormat", {
                          rate: absentRate,
                          absent,
                          total: totalSessions,
                          notRecorded: remainingUnrecorded,
                        })}
                      </span>
                    );
                  })()}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 shrink-0 text-sm">
                      <Rate value={s.assignments.completionRate} />
                    </span>
                    <span className="text-[11px] text-ink-subtle">
                      {assignmentText(s.assignments)}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
