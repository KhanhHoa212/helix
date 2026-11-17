import {
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, Info, Search, X } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { EmptyState } from "@/components/common/AsyncStates";
import type { ReportClass, ReportStudentRow } from "../../types";
import {
  AttendanceChips,
  Rate,
  RateTrack,
  assignmentText,
  needsAttention,
} from "../report/reportParts";
import StudentReportTable, {
  type StudentRowActions,
} from "../report/StudentReportTable";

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

/**
 * Class overview inside the workspace: whole-class figures, the 20% absence rule and every
 * student with a search and quick filters. Counts come from the server.
 */
export default function ClassOverviewPanel({
  report,
  actions,
}: {
  report: ReportClass;
  actions: StudentRowActions;
}) {
  const searchId = useId();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [hopeOnly, setHopeOnly] = useState(false);

  // Flags depend only on the data: one pass per report.
  const flagged = useMemo(() => {
    const set = new Set<number>();
    for (const row of report.students)
      if (needsAttention(row)) set.add(row.studentId);
    return set;
  }, [report.students]);

  const rows = useMemo(() => {
    const term = normalize(deferredSearch.trim());
    const result: ReportStudentRow[] = [];
    for (const row of report.students) {
      if (attentionOnly && !flagged.has(row.studentId)) continue;
      if (hopeOnly && !row.isHopeStudent) continue;
      if (term && !normalize(row.fullName).includes(term)) continue;
      result.push(row);
    }
    return result;
  }, [report.students, flagged, deferredSearch, attentionOnly, hopeOnly]);

  const filtering = Boolean(deferredSearch.trim()) || attentionOnly || hopeOnly;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label={tr("hopeRep:classStudentsMetric")}
          value={formatNumber(report.students.length)}
        >
          <p className="text-xs text-ink-muted">
            {tr("hopeRep:hopeAmongThem", { count: report.hopeStudents })}
          </p>
        </Metric>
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
          value={formatNumber(flagged.size)}
          danger={flagged.size > 0}
        >
          <p
            className={`text-xs ${flagged.size > 0 ? "text-rose-700" : "text-ink-muted"}`}
          >
            {flagged.size > 0
              ? tr("hopeRep:reportBelowThresholdHelp")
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

      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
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
              className="h-9 w-full rounded-lg border border-line bg-slate-50/70 pl-9 pr-8 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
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
          <div className="flex flex-wrap gap-2">
            {flagged.size > 0 ? (
              <button
                type="button"
                aria-pressed={attentionOnly}
                onClick={() => setAttentionOnly((value) => !value)}
                className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  attentionOnly
                    ? "border-rose-300 bg-rose-50 text-rose-800"
                    : "border-line text-ink-muted hover:text-ink"
                }`}
              >
                {tr("hopeRep:reportShowBelowOnly")} (
                {formatNumber(flagged.size)})
              </button>
            ) : null}
            {report.hopeStudents > 0 &&
            report.hopeStudents < report.students.length ? (
              <button
                type="button"
                aria-pressed={hopeOnly}
                onClick={() => setHopeOnly((value) => !value)}
                className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  hopeOnly
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-line text-ink-muted hover:text-ink"
                }`}
              >
                {tr("hopeRep:onlyHopeStudents", { count: report.hopeStudents })}
              </button>
            ) : null}
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState
            title={
              filtering
                ? tr("hopeRep:reportNoMatches")
                : tr("hopeRep:noStudentsInClass")
            }
            description={filtering ? tr("hopeRep:adjustFilters") : undefined}
          />
        ) : (
          <div className={search !== deferredSearch ? "opacity-70" : undefined}>
            <StudentReportTable
              classId={report.classId}
              rows={rows}
              flagged={flagged}
              actions={actions}
            />
          </div>
        )}
      </section>
    </div>
  );
}
