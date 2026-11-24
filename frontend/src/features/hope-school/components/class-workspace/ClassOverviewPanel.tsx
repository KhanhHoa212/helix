import {
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Info,
  Search,
  X,
} from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { normalizeApiError } from "@/shared/api/apiError";
import { ErrorState } from "@/components/common/AsyncStates";
import type {
  HopeAssignmentResult,
  HopeClassAssignment,
  ReportClass,
  ReportStudentRow,
} from "../../types";
import {
  AttendanceChips,
  Rate,
  RateTrack,
  assignmentText,
} from "../report/reportParts";
import type { StudentRowActions } from "../report/StudentReportTable";

/** Same threshold the mentor's results use for "low score". */
const LOW_SCORE_PERCENT = 50;

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

function Metric({
  label,
  value,
  children,
  danger,
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
  danger?: boolean;
}) {
  return (
    <div
      className={`min-w-0 space-y-1.5 rounded-xl border p-4 ${danger ? "border-rose-200 bg-rose-50/50" : "border-line bg-white"}`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
        {label}
      </p>
      <p
        className={`text-2xl font-extrabold tabular-nums ${danger ? "text-rose-700" : "text-ink"}`}
      >
        {value}
      </p>
      {children}
    </div>
  );
}

/** What the class-wide assignment list is doing; the matrix columns follow it. */
export interface AssignmentsState {
  data: HopeClassAssignment[] | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
}

type ResultLookup = Map<number, Map<number, HopeAssignmentResult>>;

/** Average of the released scores as a percentage of each assignment's maximum; null with none. */
function averagePercent(
  studentId: number,
  assignments: HopeClassAssignment[],
  lookup: ResultLookup,
): number | null {
  let sum = 0;
  let count = 0;
  for (const a of assignments) {
    const score = lookup.get(a.assignmentId)?.get(studentId)?.score;
    if (score == null || a.maxScore <= 0) continue;
    sum += (score / a.maxScore) * 100;
    count += 1;
  }
  return count === 0 ? null : Math.round(sum / count);
}

function ResultCell({
  result,
  maxScore,
}: {
  result: HopeAssignmentResult | undefined;
  maxScore: number;
}) {
  if (!result || result.status === "Open")
    return <span className="text-ink-muted">—</span>;
  let tone = "border-brand-200 bg-brand-50 text-brand-800";
  let label: string;
  if (result.score != null) {
    tone = "border-emerald-200 bg-emerald-50 text-emerald-800";
    label = `${formatNumber(result.score)} / ${formatNumber(maxScore)}`;
  } else if (result.status === "Missing") {
    tone = "border-rose-200 bg-rose-50 text-rose-800";
    label = tr("hopeRep:matrixMissing");
  } else if (result.status === "Late") {
    tone = "border-amber-200 bg-amber-50 text-amber-800";
    label = tr("hopeRep:matrixLate");
  } else if (result.status === "Submitted") {
    tone = "border-amber-200 bg-amber-50 text-amber-800";
    label = tr("hopeRep:matrixSubmitted");
  } else {
    label = tr("hopeRep:matrixNotReleased");
  }
  return (
    <span
      title={result.feedback ?? undefined}
      className={cn(
        "inline-flex min-h-9 items-center rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums",
        tone,
      )}
    >
      {label}
    </span>
  );
}

/**
 * Results of the class: summary cards, then the student × assignment matrix laid out like the
 * mentor's Results view. Read-only; attendance and counts come from the class report, scores from
 * the class assignments the representative can already read.
 */
export default function ClassOverviewPanel({
  report,
  assignments,
  actions,
}: {
  report: ReportClass;
  assignments: AssignmentsState;
  actions: StudentRowActions;
}) {
  const searchId = useId();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [attentionOnly, setAttentionOnly] = useState(false);

  const columns = useMemo(
    () =>
      [...(assignments.data ?? [])].sort(
        (a, b) =>
          a.deadline.localeCompare(b.deadline) ||
          a.assignmentId - b.assignmentId,
      ),
    [assignments.data],
  );
  const lookup = useMemo<ResultLookup>(() => {
    const map: ResultLookup = new Map();
    for (const a of columns)
      map.set(a.assignmentId, new Map(a.results.map((r) => [r.studentId, r])));
    return map;
  }, [columns]);

  const averages = useMemo(() => {
    const map = new Map<number, number | null>();
    for (const row of report.students)
      map.set(row.studentId, averagePercent(row.studentId, columns, lookup));
    return map;
  }, [report.students, columns, lookup]);

  // Hope's 20% absence rule, plus the mentor's low-score rule once scores are known.
  const flags = useMemo(() => {
    const map = new Map<number, { absence: boolean; lowScore: boolean }>();
    for (const row of report.students) {
      const avg = averages.get(row.studentId);
      const absence = row.absence.exceedsLimit;
      const lowScore = avg != null && avg < LOW_SCORE_PERCENT;
      if (absence || lowScore) map.set(row.studentId, { absence, lowScore });
    }
    return map;
  }, [report.students, averages]);

  const rows = useMemo(() => {
    const term = normalize(deferredSearch.trim());
    const result: ReportStudentRow[] = [];
    for (const row of report.students) {
      if (attentionOnly && !flags.has(row.studentId)) continue;
      if (term && !normalize(row.fullName).includes(term)) continue;
      result.push(row);
    }
    return result;
  }, [report.students, flags, deferredSearch, attentionOnly]);

  const filtering = Boolean(deferredSearch.trim()) || attentionOnly;
  const total = report.students.length;
  const attention = flags.size;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label={tr("hopeRep:classStudentsMetric")}
          value={formatNumber(total)}
        />
        <Metric
          label={tr("hopeRep:reportAttendanceRate")}
          value={<Rate value={report.attendance.rate} />}
        >
          <RateTrack
            value={report.attendance.rate}
            label={tr("hopeRep:reportAttendanceRate")}
          />
          <AttendanceChips a={report.attendance} />
        </Metric>
        <Metric
          label={tr("hopeRep:reportCompletionRate")}
          value={<Rate value={report.assignments.completionRate} />}
        >
          <RateTrack
            value={report.assignments.completionRate}
            label={tr("hopeRep:reportCompletionRate")}
          />
          <p className="text-[11px] text-ink-subtle">
            {assignmentText(report.assignments)}
          </p>
        </Metric>
        <Metric
          label={tr("hopeRep:needsAttentionMetric")}
          value={formatNumber(attention)}
          danger={attention > 0}
        >
          <p
            className={`text-xs ${attention > 0 ? "text-rose-700" : "text-ink-muted"}`}
          >
            {attention > 0
              ? tr("hopeRep:matrixAttentionHelp", {
                  percent: LOW_SCORE_PERCENT,
                })
              : tr("hopeRep:reportAllOnTrack")}
          </p>
        </Metric>
      </div>

      <details className="group rounded-lg border border-line-light bg-white/70 px-4 py-2.5 text-xs text-ink-muted">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
          <Info size={14} className="shrink-0" />
          {tr("hopeRep:reportHowCountedToggle")}
          <ChevronDown
            size={13}
            className="transition-transform group-open:rotate-180"
          />
        </summary>
        <p className="mt-2 leading-relaxed">{tr("hopeRep:reportHowCounted")}</p>
      </details>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2 text-xs">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold",
              attention
                ? "bg-rose-50 text-rose-800"
                : "bg-emerald-50 text-emerald-800",
            )}
          >
            {attention ? (
              <AlertTriangle className="size-3.5" aria-hidden />
            ) : (
              <CheckCircle2 className="size-3.5" aria-hidden />
            )}
            {tr("hopeRep:matrixNeedAttention", { count: attention, total })}
          </span>
          <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1.5 text-ink-muted">
            {tr("hopeRep:matrixRuleAbsence")}
            {" · "}
            {tr("hopeRep:matrixRuleLowScore", { percent: LOW_SCORE_PERCENT })}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-64">
            <label htmlFor={searchId} className="sr-only">
              {tr("hopeRep:reportSearchStudents")}
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              id={searchId}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("hopeRep:reportSearchStudents")}
              className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-8 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label={tr("hopeRep:clearSearch")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-subtle hover:bg-slate-200"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-1 self-start rounded-xl border border-line bg-slate-50 p-1">
            {[false, true].map((value) => (
              <button
                key={String(value)}
                type="button"
                aria-pressed={attentionOnly === value}
                onClick={() => setAttentionOnly(value)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                  attentionOnly === value
                    ? "bg-white text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {value
                  ? tr("hopeRep:matrixShowAttention")
                  : tr("hopeRep:matrixShowAll")}
              </button>
            ))}
          </div>
        </div>
      </div>

      {assignments.isError ? (
        <ErrorState
          error={normalizeApiError(assignments.error)}
          onRetry={assignments.onRetry}
        />
      ) : null}

      {total === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">
          {tr("hopeRep:noStudentsInClass")}
        </p>
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">
          {filtering
            ? tr("hopeRep:matrixNobodyNeedsAttention")
            : tr("hopeRep:noStudentsInClass")}
        </p>
      ) : (
        <div
          className={cn(
            "overflow-x-auto rounded-xl border border-line bg-white",
            search !== deferredSearch && "opacity-70",
          )}
        >
          <table className="w-full min-w-max border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs text-ink-muted">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 min-w-56 bg-slate-50 px-4 py-3 font-medium"
                >
                  {tr("hopeRep:student")}
                </th>
                <th scope="col" className="px-3 py-3 font-medium">
                  {tr("hopeRep:matrixAttendance")}
                </th>
                <th scope="col" className="px-3 py-3 font-medium">
                  {tr("hopeRep:matrixAverage")}
                </th>
                {columns.map((a) => (
                  <th
                    key={a.assignmentId}
                    scope="col"
                    className="max-w-40 px-3 py-3 align-bottom font-medium"
                  >
                    <span
                      className="line-clamp-2 font-semibold text-ink"
                      title={a.title}
                    >
                      {a.title}
                    </span>
                    <span className="mt-0.5 block whitespace-nowrap tabular-nums">
                      {formatDateTime(a.deadline)}
                    </span>
                  </th>
                ))}
                {assignments.isPending ? (
                  <th scope="col" className="px-3 py-3 font-medium">
                    {tr("hopeRep:loadingAssignments")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((s) => {
                const flag = flags.get(s.studentId);
                const avg = averages.get(s.studentId);
                const { present, late, absent, excused, notRecorded } =
                  s.attendance;
                const held = present + late + absent + excused + notRecorded;
                const preview = () =>
                  actions.onPreview(report.classId, s.studentId);
                return (
                  <tr key={s.studentId} className="align-top">
                    <th
                      scope="row"
                      className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-normal"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          actions.onOpen(report.classId, s.studentId)
                        }
                        onMouseEnter={preview}
                        onFocus={preview}
                        title={tr("hopeRep:reportOpenStudent", {
                          name: s.fullName,
                        })}
                        className="block max-w-56 truncate rounded-md text-left font-semibold text-ink hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        {s.fullName}
                      </button>
                      {flag ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {flag.absence ? (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                              {tr("hopeRep:matrixFlagHighAbsence")}
                            </span>
                          ) : null}
                          {flag.lowScore ? (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                              {tr("hopeRep:matrixFlagLowScore")}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </th>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                      <span
                        className={cn(
                          "font-semibold",
                          s.absence.exceedsLimit ? "text-rose-700" : "text-ink",
                        )}
                      >
                        {tr("hopeRep:matrixAbsences", {
                          absent: s.absence.absences,
                          allowed: s.absence.allowedAbsences,
                        })}
                      </span>
                      <span className="block text-xs text-ink-muted">
                        {tr("hopeRep:matrixPresentOfHeld", {
                          present: present + late,
                          held,
                        })}
                        {notRecorded > 0
                          ? ` · ${tr("hopeRep:matrixNotRecorded", { count: notRecorded })}`
                          : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                      {avg == null ? (
                        <span className="text-ink-muted">—</span>
                      ) : (
                        <span
                          className={cn(
                            "font-semibold",
                            avg < LOW_SCORE_PERCENT
                              ? "text-rose-700"
                              : "text-ink",
                          )}
                        >
                          {avg}%
                        </span>
                      )}
                    </td>
                    {columns.map((a) => (
                      <td key={a.assignmentId} className="px-3 py-3">
                        <ResultCell
                          result={lookup.get(a.assignmentId)?.get(s.studentId)}
                          maxScore={a.maxScore}
                        />
                      </td>
                    ))}
                    {assignments.isPending ? (
                      <td className="px-3 py-3 text-ink-muted">…</td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!assignments.isPending &&
      !assignments.isError &&
      columns.length === 0 &&
      total > 0 ? (
        <p className="text-xs text-ink-muted">
          {tr("hopeRep:matrixNoAssignments")}
        </p>
      ) : null}
    </div>
  );
}
