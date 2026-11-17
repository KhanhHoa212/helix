import { useMemo, useState } from "react";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import type { HopeSessionAttendanceRow } from "../../types";
import { HopeBadge } from "../report/StudentReportTable";
import { attendanceStyle } from "../report/statusStyles";
import StudentAvatar from "../StudentAvatar";

const ORDER = [
  "Present",
  "Late",
  "Absent",
  "Excused",
  "NotRecorded",
  "Upcoming",
] as const;

/** Attendance of one lesson, read-only: status and the mentor's note per student. */
export default function SessionAttendancePanel({
  rows,
  cancelled = false,
}: {
  rows: HopeSessionAttendanceRow[];
  /** A cancelled lesson has no roll call. */
  cancelled?: boolean;
}) {
  const [hopeOnly, setHopeOnly] = useState(false);
  // Counts per status in one pass.
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const row of rows)
      result.set(row.attendance, (result.get(row.attendance) ?? 0) + 1);
    return result;
  }, [rows]);
  const hopeCount = useMemo(
    () => rows.filter((r) => r.isHopeStudent).length,
    [rows],
  );
  const shown = hopeOnly ? rows.filter((r) => r.isHopeStudent) : rows;

  if (cancelled || rows.length === 0)
    return (
      <p className="py-8 text-center text-sm text-ink-subtle">
        {tr(
          cancelled
            ? "hopeRep:cancelledNoAttendance"
            : "hopeRep:noAttendanceRoster",
        )}
      </p>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {ORDER.filter((key) => (counts.get(key) ?? 0) > 0).map((key) => (
            <span
              key={key}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${attendanceStyle[key].tone}`}
            >
              {tr(attendanceStyle[key].key)}
              <strong className="tabular-nums">
                {formatNumber(counts.get(key) ?? 0)}
              </strong>
            </span>
          ))}
        </div>
        {hopeCount > 0 && hopeCount < rows.length ? (
          <button
            type="button"
            aria-pressed={hopeOnly}
            onClick={() => setHopeOnly((value) => !value)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              hopeOnly
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-line text-ink-muted hover:text-ink"
            }`}
          >
            {tr("hopeRep:onlyHopeStudents", { count: hopeCount })}
          </button>
        ) : null}
      </div>
      <div className="relative overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            <tr>
              <th scope="col" className="w-12 px-3 py-2.5">
                #
              </th>
              <th scope="col" className="px-3 py-2.5">
                {tr("hopeRep:student")}
              </th>
              <th scope="col" className="px-3 py-2.5">
                {tr("hopeRep:reportAttendanceRate")}
              </th>
              <th scope="col" className="px-3 py-2.5">
                {tr("hopeRep:sessionNote")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((row, index) => {
              const style = attendanceStyle[row.attendance];
              return (
                <tr
                  key={row.studentId}
                  className={
                    row.attendance === "Absent" ? "bg-rose-50/40" : undefined
                  }
                >
                  <td className="px-3 py-2.5 text-ink-subtle tabular-nums">
                    {index + 1}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <StudentAvatar name={row.fullName} />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold text-ink">
                          <span className="truncate">{row.fullName}</span>
                          {row.isHopeStudent ? <HopeBadge /> : null}
                        </p>
                        <p className="truncate text-[11px] text-ink-subtle">
                          {row.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${style.tone}`}
                    >
                      {tr(style.key)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-ink-muted">
                    {row.note || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
