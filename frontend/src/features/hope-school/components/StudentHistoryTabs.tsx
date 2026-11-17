import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
} from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { Badge } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { formatTimeRange } from "../reportFormat";
import { AttendanceChips, Rate, RateTrack } from "./report/reportParts";
import { assignmentStyle, attendanceStyle } from "./report/statusStyles";
import type { HopeClassAttendance } from "../types";

/**
 * Collapsible block for one class of the student. Each class is reported on its own:
 * attendance and results of different classes are never added together.
 */
function ClassBlock({
  classId,
  className,
  subtitle,
  isCurrent,
  defaultOpen,
  summary,
  children,
}: {
  classId: number;
  className: string;
  subtitle: string;
  isCurrent: boolean;
  defaultOpen: boolean;
  summary: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <div className="space-y-2.5 bg-slate-50/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="flex min-w-0 items-start gap-2 text-left"
          >
            <span className="mt-0.5 text-ink-subtle">
              {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </span>
            <span className="min-w-0">
              <span
                className="block truncate text-sm font-bold text-ink"
                title={className}
              >
                {className}
              </span>
              <span
                className="block truncate text-[11px] text-ink-muted"
                title={subtitle}
              >
                {subtitle}
              </span>
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <Badge tone={isCurrent ? "success" : "neutral"}>
              {isCurrent ? tr("hopeRep:classCurrent") : tr("hopeRep:classLeft")}
            </Badge>
            <Link
              to={`/hope-school-rep/classes/${classId}`}
              aria-label={tr("hopeRep:openClass")}
              title={tr("hopeRep:openClass")}
              className="rounded-md p-1 text-ink-subtle hover:bg-white hover:text-brand-700"
            >
              <ExternalLink size={14} />
            </Link>
          </div>
        </div>
        <div className="pl-6">{summary}</div>
      </div>
      {open ? <div className="border-t border-line">{children}</div> : null}
    </section>
  );
}

function Truncated({ show, count }: { show: boolean; count: number }) {
  return show ? (
    <p className="px-4 py-2 text-[11px] text-ink-subtle">
      {tr("hopeRep:historyTruncated", { count })}
    </p>
  ) : null;
}

function StatTile({
  label,
  value,
  children,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
  tone?: "neutral" | "danger";
}) {
  return (
    <div
      className={`min-w-0 space-y-1.5 rounded-lg border p-3 ${tone === "danger" ? "border-rose-200 bg-rose-50/60" : "border-line bg-white"}`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
        {label}
      </p>
      <div
        className={`text-xl font-extrabold tabular-nums ${tone === "danger" ? "text-rose-700" : "text-ink"}`}
      >
        {value}
      </div>
      {children}
    </div>
  );
}

/** One class of the attendance log: its own figures, then every held lesson. */
function ClassAttendancePanel({ cls }: { cls: HopeClassAttendance }) {
  // Optional columns only appear when at least one lesson has something to show.
  const hasTopic = cls.rows.some((r) => r.title);
  const hasNote = cls.rows.some((r) => r.note);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className="truncate text-sm font-bold text-ink"
            title={cls.className}
          >
            {cls.className}
          </p>
          <p
            className="truncate text-[11px] text-ink-muted"
            title={`${cls.courseName} · ${cls.programName}`}
          >
            {cls.courseName} · {cls.programName}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge tone={cls.isCurrent ? "success" : "neutral"}>
            {cls.isCurrent
              ? tr("hopeRep:classCurrent")
              : tr("hopeRep:classLeft")}
          </Badge>
          <Link
            to={`/hope-school-rep/classes/${cls.classId}`}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-ink-muted hover:border-brand-300 hover:text-brand-700"
          >
            {tr("hopeRep:openClass")}
            <ExternalLink size={12} />
          </Link>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <StatTile
          label={tr("hopeRep:reportAttendanceRate")}
          value={<Rate value={cls.summary.rate} />}
        >
          <RateTrack
            value={cls.summary.rate}
            label={tr("hopeRep:reportAttendanceRate")}
          />
        </StatTile>
        {(() => {
          const totalSessions =
            cls.absence && cls.absence.expectedSessions > 0
              ? cls.absence.expectedSessions
              : cls.rows.length;
          return (
            <StatTile
              label={tr("hopeRep:absencesLabel")}
              tone={cls.summary.absent > 0 ? "danger" : "neutral"}
              value={`${formatNumber(cls.summary.absent)}/${formatNumber(totalSessions)}`}
            >
              <p className="text-[11px] text-ink-muted">
                {tr("hopeRep:absenceRatioNote")}
              </p>
            </StatTile>
          );
        })()}
        <StatTile
          label={tr("hopeRep:lessonsHeld")}
          value={formatNumber(cls.rows.length)}
        >
          <AttendanceChips a={cls.summary} />
        </StatTile>
      </div>

      {cls.rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-4 text-center text-xs text-ink-subtle">
          {tr("hopeRep:noAttendanceHistory")}
        </p>
      ) : (
        <div className="relative max-h-[300px] overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-[1] bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              <tr>
                <th scope="col" className="px-4 py-2">
                  {tr("hopeRep:sessionDate")}
                </th>
                {hasTopic ? (
                  <th scope="col" className="px-4 py-2">
                    {tr("hopeRep:sessionTopic")}
                  </th>
                ) : null}
                <th scope="col" className="px-4 py-2 text-right">
                  {tr("hopeRep:reportAttendanceRate")}
                </th>
                {hasNote ? (
                  <th scope="col" className="px-4 py-2">
                    {tr("hopeRep:sessionNote")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {cls.rows.map((row) => {
                const style = attendanceStyle[row.attendance];
                return (
                  <tr
                    key={row.sessionId}
                    className={
                      row.attendance === "Absent" ? "bg-rose-50/40" : undefined
                    }
                  >
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span className="font-semibold text-ink">
                        {formatDate(row.date, "ddd, DD/MM/YYYY")}
                      </span>
                      <span className="ml-2 text-[11px] text-ink-subtle">
                        {formatTimeRange(row.startTime, row.endTime)}
                      </span>
                    </td>
                    {hasTopic ? (
                      <td className="px-4 py-2.5 text-ink-muted">
                        {row.title || "—"}
                      </td>
                    ) : null}
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${style.tone}`}
                      >
                        {tr(style.key)}
                      </span>
                    </td>
                    {hasNote ? (
                      <td className="px-4 py-2.5 text-ink-muted">
                        {row.note || "—"}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Truncated show={cls.truncated} count={cls.rows.length} />
    </div>
  );
}

/**
 * Attendance class by class. A selector picks the class (current classes first); each class
 * shows only its own rate, 20% allowance and lessons, never totals across classes.
 */
export function AttendanceLogTab({ studentId }: { studentId: number }) {
  const { user } = useAuth();
  const [selected, setSelected] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ["hope-school", user?.id, "student", studentId, "attendance"],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getStudentAttendance(studentId, signal),
    staleTime: 60 * 1000,
  });
  const data = query.data;

  if (query.isPending)
    return <LoadingState label={tr("hopeRep:historyLoading")} />;
  if (query.isError)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  if (!data || data.classes.length === 0)
    return (
      <p className="flex flex-col items-center gap-2 py-8 text-center text-sm text-ink-subtle">
        <CalendarCheck size={22} />
        {tr("hopeRep:noAttendanceHistory")}
      </p>
    );

  const current =
    data.classes.find((c) => c.classId === selected) ?? data.classes[0];

  return (
    <div className="space-y-4">
      {data.classes.length > 1 ? (
        <div
          role="group"
          aria-label={tr("hopeRep:pickClass")}
          className="flex flex-wrap gap-2"
        >
          {data.classes.map((cls) => {
            const active = cls.classId === current.classId;
            return (
              <button
                key={cls.classId}
                type="button"
                aria-pressed={active}
                onClick={() => setSelected(cls.classId)}
                className={`flex min-w-0 max-w-[260px] flex-col rounded-lg border px-3 py-2 text-left transition-colors ${
                  active
                    ? "border-brand-600 bg-brand-50"
                    : "border-line bg-white hover:border-slate-300"
                }`}
              >
                <span
                  className="truncate text-xs font-semibold text-ink"
                  title={cls.className}
                >
                  {cls.className}
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-muted">
                  <Rate value={cls.summary.rate} />
                  {!cls.isCurrent ? (
                    <span>{tr("hopeRep:classLeft")}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <ClassAttendancePanel cls={current} />
      <p className="text-[11px] text-ink-subtle">
        {tr("hopeRep:perClassNote")}
      </p>
    </div>
  );
}

/** Placement results, then results class by class with each class's own completion rate. */
export function GradebookTab({ studentId }: { studentId: number }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["hope-school", user?.id, "student", studentId, "gradebook"],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getStudentGradebook(studentId, signal),
    staleTime: 60 * 1000,
  });
  const data = query.data;

  if (query.isPending)
    return <LoadingState label={tr("hopeRep:historyLoading")} />;
  if (query.isError)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  if (!data) return null;

  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
          <Award size={16} className="text-brand-700" />
          {tr("hopeRep:placementResults")}
        </h3>
        {data.placements.length === 0 ? (
          <p className="text-xs text-ink-subtle">
            {tr("hopeRep:noPlacementResults")}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.placements.map((p) => (
              <li
                key={p.attemptId}
                className="rounded-lg border border-line px-3.5 py-2.5"
              >
                <p
                  className="truncate text-sm font-semibold text-ink"
                  title={p.assessmentTitle}
                >
                  {p.assessmentTitle}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-ink tabular-nums">
                    {formatNumber(p.totalScore)}/{formatNumber(p.maxScore)} ·{" "}
                    {formatNumber(p.percent, { maximumFractionDigits: 0 })}%
                  </span>
                  <Badge tone="info">{p.cefrLevel}</Badge>
                </p>
                <p className="mt-0.5 text-[11px] text-ink-subtle">
                  {formatDateTime(p.takenAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <ClipboardList size={16} className="text-brand-700" />
          {tr("hopeRep:assignmentResults")}
        </h3>
        {data.classes.length === 0 ? (
          <p className="text-xs text-ink-subtle">
            {tr("hopeRep:noAssignmentsDue")}
          </p>
        ) : (
          data.classes.map((cls, index) => {
            return (
              <ClassBlock
                key={cls.classId}
                classId={cls.classId}
                className={cls.className}
                subtitle={`${cls.courseName} · ${cls.programName}`}
                isCurrent={cls.isCurrent}
                defaultOpen={index === 0}
                summary={
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-3">
                      <span className="w-12 shrink-0 text-base">
                        <Rate value={cls.totals.completionRate} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <RateTrack
                          value={cls.totals.completionRate}
                          label={tr("hopeRep:reportCompletionRate")}
                        />
                      </div>
                    </div>
                    <p className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                      {cls.totals.due === 0
                        ? tr("hopeRep:reportNoDeadlines")
                        : tr("hopeRep:reportAssignmentDetail", {
                            submitted: cls.totals.submitted,
                            due: cls.totals.due,
                          })}
                    </p>
                  </div>
                }
              >
                {cls.assignments.length === 0 ? (
                  <p className="px-4 py-4 text-xs text-ink-subtle">
                    {tr("hopeRep:noAssignmentsDue")}
                  </p>
                ) : (
                  <ul className="max-h-[300px] divide-y divide-line overflow-auto">
                    {cls.assignments.map((a) => {
                      const style = assignmentStyle[a.status];
                      const graded =
                        a.status === "Graded" || a.status === "Returned";
                      return (
                        <li
                          key={a.assignmentId}
                          className="space-y-1 px-4 py-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-ink">
                                {a.title}
                              </p>
                              <p className="text-[11px] text-ink-muted">
                                {tr("hopeRep:assignmentDeadline", {
                                  time: formatDateTime(a.deadline),
                                })}
                                {a.submittedAt
                                  ? ` · ${tr("hopeRep:assignmentSubmittedAt", {
                                      time: formatDateTime(a.submittedAt),
                                    })}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {a.score !== null ? (
                                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 tabular-nums">
                                  {tr("hopeRep:assignmentScore", {
                                    score: formatNumber(a.score),
                                    max: formatNumber(a.maxScore),
                                  })}
                                </span>
                              ) : graded ? (
                                <span className="text-[11px] italic text-ink-subtle">
                                  {tr("hopeRep:scoreNotReleasedShort")}
                                </span>
                              ) : null}
                              <Badge tone={style.tone}>{tr(style.key)}</Badge>
                            </div>
                          </div>
                          {a.feedback ? (
                            <p className="whitespace-pre-line rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-ink-muted">
                              {a.feedback}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <Truncated
                  show={cls.truncated}
                  count={cls.assignments.length}
                />
              </ClassBlock>
            );
          })
        )}
      </section>
    </div>
  );
}
