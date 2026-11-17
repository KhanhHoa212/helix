import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatPercent } from "@/shared/i18n/formatting";
import type {
  ReportAbsence,
  ReportAssignments,
  ReportAttendance,
  ReportClass,
  ReportStudentRow,
} from "../../types";

/** Lower edge of the amber colour band; rates below it are shown in red (colour only, no warning). */
const LOW_RATE_BAND = 0.6;

/** Green from 80%, amber from 60%, red below; grey when there is nothing to measure. */
export function rateTone(rate: number | null) {
  if (rate === null) return "text-ink-subtle";
  if (rate >= 0.8) return "text-emerald-700";
  if (rate >= LOW_RATE_BAND) return "text-amber-700";
  return "text-rose-700";
}

function barTone(rate: number) {
  if (rate >= 0.8) return "bg-emerald-500";
  if (rate >= LOW_RATE_BAND) return "bg-amber-500";
  return "bg-rose-500";
}

/** The only warning: more than 20% absences (server rule). */
export function needsAttention(row: ReportStudentRow) {
  return row.absence.exceedsLimit;
}

/**
 * Program-wide figures are sums of the server's per-class counts, with the same formulas
 * the server uses: (present + late) / (present + late + absent) and submitted / due.
 */
export function programTotals(classes: ReportClass[]) {
  let attended = 0;
  let counted = 0;
  let due = 0;
  let submitted = 0;
  for (const c of classes) {
    attended += c.attendance.present + c.attendance.late;
    counted += c.attendance.present + c.attendance.late + c.attendance.absent;
    due += c.assignments.due;
    submitted += c.assignments.submitted;
  }
  return {
    attended,
    counted,
    due,
    submitted,
    attendance: counted === 0 ? null : attended / counted,
    completion: due === 0 ? null : submitted / due,
  };
}

export function Rate({ value }: { value: number | null }) {
  return (
    <span className={`font-bold tabular-nums ${rateTone(value)}`}>
      {value === null ? "—" : formatPercent(value)}
    </span>
  );
}

/** Thin progress bar; nothing is drawn when there is nothing to measure. */
export function RateTrack({
  value,
  label,
}: {
  value: number | null;
  label: string;
}) {
  if (value === null) return null;
  const width = Math.round(value * 100);
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-slate-100"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={width}
    >
      {/* Width is the measured rate, a runtime value. */}
      <div
        className={`h-full rounded-full ${barTone(value)}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

const attendanceChips = [
  {
    key: "present",
    label: "hopeRep:reportChipPresent",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  {
    key: "late",
    label: "hopeRep:reportChipLate",
    tone: "border-amber-200 bg-amber-50 text-amber-800",
  },
  {
    key: "absent",
    label: "hopeRep:reportChipAbsent",
    tone: "border-rose-200 bg-rose-50 text-rose-800",
  },
  {
    key: "excused",
    label: "hopeRep:reportChipExcused",
    tone: "border-slate-200 bg-slate-50 text-slate-700",
  },
  {
    key: "notRecorded",
    label: "hopeRep:reportChipNotRecorded",
    tone: "border-dashed border-slate-300 bg-white text-ink-subtle",
  },
] as const;

/** Only the non-zero attendance counts, as small coloured chips. */
export function AttendanceChips({ a }: { a: ReportAttendance }) {
  const shown = attendanceChips.filter((chip) => a[chip.key] > 0);
  if (shown.length === 0)
    return (
      <span className="text-[11px] text-ink-subtle">
        {tr("hopeRep:reportNoSessions")}
      </span>
    );
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((chip) => (
        <span
          key={chip.key}
          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${chip.tone}`}
        >
          {tr(chip.label, { count: a[chip.key] })}
        </span>
      ))}
    </span>
  );
}

export function assignmentText(a: ReportAssignments) {
  return a.due === 0
    ? tr("hopeRep:reportNoDeadlines")
    : tr("hopeRep:reportAssignmentDetail", {
        submitted: a.submitted,
        due: a.due,
      });
}

export function WarningTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">
      <AlertTriangle size={11} />
      {children}
    </span>
  );
}

/**
 * The 20% absence allowance as one plain-text tag: absences against the allowance and what
 * is left (or how far over). Red when over the limit, amber when the allowance is used up.
 */
export function AbsenceMeter({ absence }: { absence: ReportAbsence }) {
  const { absences, allowedAbsences, expectedSessions, exceedsLimit } = absence;
  const left = allowedAbsences - absences;
  const tone = exceedsLimit
    ? "border-rose-200 bg-rose-50 text-rose-800"
    : left === 0 && absences > 0
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-line bg-white text-ink-muted";

  return (
    <span
      className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-md border px-2 py-0.5 text-[11px] ${tone}`}
      title={tr("hopeRep:absenceAllowance", { sessions: expectedSessions })}
    >
      <span className="font-semibold tabular-nums">
        {tr("hopeRep:absenceOfAllowed", {
          absences,
          allowed: allowedAbsences,
        })}
      </span>
      <span aria-hidden="true">·</span>
      <span>
        {exceedsLimit
          ? tr("hopeRep:absenceOver", { count: absences - allowedAbsences })
          : tr("hopeRep:absenceLeft", { count: left })}
      </span>
    </span>
  );
}
