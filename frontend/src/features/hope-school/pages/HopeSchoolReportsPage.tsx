import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  BarChart3,
  Calendar,
  Download,
  ExternalLink,
  Info,
  Users,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { Badge, statusTone } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { hopeClassStatus, hopeProgramStatus } from "../display";
import type {
  ReportAssignments,
  ReportAttendance,
  ReportClass,
} from "../types";

function positiveId(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/** Green from 80%, amber from 60%, red below; grey when there is nothing to measure. */
function rateTone(rate: number | null) {
  if (rate === null) return "text-ink-subtle";
  if (rate >= 0.8) return "text-emerald-700";
  if (rate >= 0.6) return "text-amber-700";
  return "text-rose-700";
}

function Rate({ value }: { value: number | null }) {
  return (
    <span className={`font-bold ${rateTone(value)}`}>
      {value === null ? "—" : formatPercent(value)}
    </span>
  );
}

function RateBar({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | null;
  detail: string;
}) {
  const width = value === null ? 0 : Math.round(value * 100);
  const bar =
    value === null
      ? "bg-slate-200"
      : value >= 0.8
        ? "bg-emerald-500"
        : value >= 0.6
          ? "bg-amber-500"
          : "bg-rose-500";
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold text-ink-muted">{label}</span>
        <Rate value={value} />
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
        {/* Width is the measured rate, a runtime value. */}
        <div
          className={`h-full rounded-full ${bar}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p className="mt-1 text-[11px] text-ink-subtle">{detail}</p>
    </div>
  );
}

function attendanceDetail(a: ReportAttendance) {
  return tr("hopeRep:reportAttendanceDetail", {
    present: a.present,
    late: a.late,
    absent: a.absent,
    excused: a.excused,
    notRecorded: a.notRecorded,
  });
}

function assignmentDetail(a: ReportAssignments) {
  return tr("hopeRep:reportAssignmentDetail", {
    submitted: a.submitted,
    due: a.due,
  });
}

function ClassReportCard({ report }: { report: ReportClass }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white shadow-xs">
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="break-words text-base font-bold text-ink">
                {report.className}
              </h3>
              <Badge tone={statusTone(report.status)}>
                {hopeClassStatus(report.status)}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              {report.courseName}
              {report.startDate || report.endDate
                ? ` · ${report.startDate ? formatDate(report.startDate) : tr("hopeRep:tbd")} – ${report.endDate ? formatDate(report.endDate) : tr("hopeRep:tbd")}`
                : ""}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            <Users size={13} />
            {tr("hopeRep:classHopeStudents", { count: report.hopeStudents })}
          </span>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <RateBar
            label={tr("hopeRep:reportAttendanceRate")}
            value={report.attendance.rate}
            detail={attendanceDetail(report.attendance)}
          />
          <RateBar
            label={tr("hopeRep:reportCompletionRate")}
            value={report.assignments.completionRate}
            detail={assignmentDetail(report.assignments)}
          />
        </div>
      </div>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-ink-subtle">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                {tr("hopeRep:student")}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {tr("hopeRep:reportAttendanceRate")}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {tr("hopeRep:reportSessions")}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {tr("hopeRep:reportCompletionRate")}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {tr("hopeRep:reportAssignmentsColumn")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {report.students.map((s) => (
              <tr key={s.studentId}>
                <td className="px-4 py-2.5 font-semibold text-ink">
                  {s.fullName}
                </td>
                <td className="px-4 py-2.5">
                  <Rate value={s.attendance.rate} />
                </td>
                <td className="px-4 py-2.5 text-ink-muted">
                  {attendanceDetail(s.attendance)}
                </td>
                <td className="px-4 py-2.5">
                  <Rate value={s.assignments.completionRate} />
                </td>
                <td className="px-4 py-2.5 text-ink-muted">
                  {assignmentDetail(s.assignments)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * Hope School reports: attendance and assignment completion of Hope students, for the
 * programs a coordinator chose to share. Numbers come from the server; nothing is computed here.
 */
export default function HopeSchoolReportsPage() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = positiveId(searchParams.get("program"));

  const list = useQuery({
    queryKey: ["hope-school", user?.id, "reports", "programs"],
    queryFn: ({ signal }) => hopeSchoolApi.getSharedReports(signal),
  });
  const programs = list.data ?? [];
  // Default to the first shared program; ignore ids that are not shared (any more).
  const selectedId =
    requested && programs.some((p) => p.programId === requested)
      ? requested
      : programs[0]?.programId;

  const report = useQuery({
    queryKey: ["hope-school", user?.id, "reports", "program", selectedId],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getProgramReport(selectedId!, signal),
    enabled: selectedId !== undefined,
  });

  const [exporting, setExporting] = useState(false);
  async function exportReport() {
    if (!selectedId || exporting) return;
    setExporting(true);
    try {
      const blob = await hopeSchoolApi.exportProgramReport(
        selectedId,
        getLanguage(),
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `hope_school_report_${selectedId}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(tr("hopeRep:reportExported"));
    } catch (cause) {
      toast.error(getErrorMessage(normalizeApiError(cause)));
    } finally {
      setExporting(false);
    }
  }

  const data = report.data;

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
          <Link
            to="/hope-school-rep"
            className="transition-colors hover:text-brand-700"
          >
            {tr("hopeRep:overview")}
          </Link>
          <span>/</span>
          <span className="text-brand-700">{tr("hopeRep:reportsTitle")}</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {tr("hopeRep:reportsTitle")}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {tr("hopeRep:reportsIntro")}
        </p>
      </div>

      {list.isPending && <LoadingState label={tr("hopeRep:reportsLoading")} />}
      {list.isError && (
        <ErrorState
          error={normalizeApiError(list.error)}
          onRetry={() => void list.refetch()}
        />
      )}
      {list.isSuccess && programs.length === 0 && (
        <EmptyState
          title={tr("hopeRep:reportsEmpty")}
          description={tr("hopeRep:reportsEmptyHelp")}
        />
      )}

      {programs.length > 0 && (
        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label={tr("hopeRep:reportsTitle")}
        >
          {programs.map((p) => {
            const active = p.programId === selectedId;
            return (
              <button
                key={p.programId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() =>
                  setSearchParams(
                    { program: String(p.programId) },
                    { replace: true },
                  )
                }
                className={`rounded-xl border px-3.5 py-2 text-left text-xs transition-colors ${
                  active
                    ? "border-brand-600 bg-brand-50 text-brand-900"
                    : "border-line bg-white text-ink hover:border-brand-300"
                }`}
              >
                <span className="block font-bold">{p.name}</span>
                <span className="text-ink-muted">
                  {hopeProgramStatus(p.status)} ·{" "}
                  {tr("hopeRep:reportProgramCounts", {
                    classes: p.classesWithHopeStudents,
                    students: p.hopeStudents,
                  })}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selectedId !== undefined && report.isPending && (
        <LoadingState label={tr("hopeRep:reportLoading")} />
      )}
      {report.isError && (
        <ErrorState
          error={normalizeApiError(report.error)}
          onRetry={() => void report.refetch()}
        />
      )}

      {data && (
        <div className="space-y-5">
          <div className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-xs sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-lg font-bold text-ink">
                  {data.programName}
                </h2>
                <Badge tone={statusTone(data.programStatus)}>
                  {hopeProgramStatus(data.programStatus)}
                </Badge>
              </div>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                {(data.startDate || data.endDate) && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={12} />
                    {data.startDate
                      ? formatDate(data.startDate)
                      : tr("hopeRep:tbd")}{" "}
                    –{" "}
                    {data.endDate
                      ? formatDate(data.endDate)
                      : tr("hopeRep:tbd")}
                  </span>
                )}
                <span>
                  {tr("hopeRep:reportGenerated", {
                    time: formatDateTime(data.generatedAt),
                  })}
                </span>
              </p>
              {data.hopeSchoolLink && (
                <a
                  href={data.hopeSchoolLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                >
                  <ExternalLink size={12} />
                  {tr("hopeRep:externalResource")}
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => void exportReport()}
              disabled={exporting || data.classes.length === 0}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={15} className="text-brand-600" />
              {exporting
                ? tr("hopeRep:exporting")
                : tr("hopeRep:exportStudents")}
            </button>
          </div>

          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-ink-muted">
            <Info size={14} className="mt-0.5 shrink-0" />
            {tr("hopeRep:reportHowCounted")}
          </p>

          {data.classes.length === 0 ? (
            <EmptyState
              title={tr("hopeRep:reportNoClasses")}
              description={tr("hopeRep:reportNoClassesHelp")}
            />
          ) : (
            data.classes.map((cls) => (
              <ClassReportCard key={cls.classId} report={cls} />
            ))
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-ink-subtle">
            <BarChart3 size={12} />
            {tr("hopeRep:reportTotals", {
              classes: formatNumber(data.classes.length),
              students: formatNumber(
                data.classes.reduce((n, c) => n + c.hopeStudents, 0),
              ),
            })}
          </p>
        </div>
      )}
    </div>
  );
}
