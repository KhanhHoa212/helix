import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquare,
  User,
  X,
} from "lucide-react";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { AttendanceHistoryRow } from "@/features/attendance/types";
import { useAuth } from "@/features/auth/AuthContext";
import type { Session } from "@/features/sessions/types";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { formatDate } from "@/shared/utils/date";

interface ClassOption {
  classId: number;
  className: string;
  courseName?: string | null;
  mentorName: string;
  sessions: Session[];
}

type AttendanceFilter = "all" | "Present" | "Absent" | "pending";

function normalizeStatus(
  status?: AttendanceHistoryRow["status"],
): "Present" | "Absent" | undefined {
  if (status === "Present" || status === "Late") return "Present";
  if (status === "Absent" || status === "Excused") return "Absent";
  return undefined;
}

function sortSessions(sessions: Session[]) {
  return [...sessions]
    .filter((s) => s.status !== "Cancelled")
    .sort(
      (a, b) =>
        a.sessionDate.localeCompare(b.sessionDate) ||
        a.startTime.localeCompare(b.startTime) ||
        a.id - b.id,
    );
}

function computeStats(
  sessions: Session[],
  records: Map<number, AttendanceHistoryRow>,
) {
  const presentCount = sessions.filter(
    (s) => normalizeStatus(records.get(s.id)?.status) === "Present",
  ).length;
  const absentCount = sessions.filter(
    (s) => normalizeStatus(records.get(s.id)?.status) === "Absent",
  ).length;
  const pendingCount = sessions.filter((s) => !records.has(s.id)).length;
  const recordedCount = presentCount + absentCount;
  const ratePct =
    recordedCount > 0 ? Math.round((presentCount / recordedCount) * 100) : null;
  const firstDate = sessions[0]?.sessionDate;
  const lastDate = sessions[sessions.length - 1]?.sessionDate;
  const dateRange =
    firstDate && lastDate
      ? `${formatDate(firstDate, "DD/MM/YYYY")} – ${formatDate(lastDate, "DD/MM/YYYY")}`
      : "";
  return {
    presentCount,
    absentCount,
    pendingCount,
    recordedCount,
    ratePct,
    dateRange,
  };
}

function AttendanceDonutChart({
  presentCount,
  absentCount,
  ratePct,
  label,
  size = "md",
}: {
  presentCount: number;
  absentCount: number;
  ratePct: number | null;
  label: string;
  size?: "sm" | "md";
}) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const recorded = presentCount + absentCount;
  const presentArc =
    recorded > 0 ? (presentCount / recorded) * circumference : 0;
  const absentArc = recorded > 0 ? (absentCount / recorded) * circumference : 0;
  const dim = size === "sm" ? "h-20 w-20" : "h-24 w-24";

  return (
    <div
      className={cn("relative grid shrink-0 place-items-center", dim)}
      role="img"
      aria-label={`${label}: ${ratePct !== null ? `${ratePct}%` : "—"}`}
    >
      <svg
        viewBox="0 0 112 112"
        className={cn("-rotate-90", dim)}
        aria-hidden="true"
      >
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth="11"
        />
        {absentArc > 0 && (
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke="#ef4444"
            strokeWidth="11"
            strokeDasharray={`${absentArc} ${circumference}`}
            strokeDashoffset={-presentArc}
            strokeLinecap={presentArc === 0 ? "round" : "butt"}
          />
        )}
        {presentArc > 0 && (
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke="#10b981"
            strokeWidth="11"
            strokeDasharray={`${presentArc} ${circumference}`}
            strokeDashoffset={0}
            strokeLinecap={absentArc === 0 ? "round" : "butt"}
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={cn(
            "font-bold leading-none tabular-nums",
            size === "sm" ? "text-lg" : "text-xl",
            ratePct === null
              ? "text-ink-muted"
              : ratePct < 70
                ? "text-red-700"
                : "text-emerald-700",
          )}
        >
          {ratePct !== null ? `${ratePct}%` : "—"}
        </span>
      </div>
    </div>
  );
}

function ClassAttendanceDetail({
  cls,
  records,
  collapsible,
  defaultExpanded,
  onBack,
}: {
  cls: ClassOption;
  records: Map<number, AttendanceHistoryRow>;
  collapsible: boolean;
  defaultExpanded: boolean;
  onBack?: () => void;
}) {
  const { t } = useTranslation("classSpace");
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [statusFilter, setStatusFilter] = useState<AttendanceFilter>("all");

  const sessions = useMemo(() => sortSessions(cls.sessions), [cls.sessions]);
  const {
    presentCount,
    absentCount,
    pendingCount,
    recordedCount,
    ratePct,
    dateRange,
  } = computeStats(sessions, records);

  const visibleSessions = sessions.filter((s) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "pending") return !records.has(s.id);
    return normalizeStatus(records.get(s.id)?.status) === statusFilter;
  });

  const accentBar =
    ratePct === null
      ? "bg-slate-200"
      : ratePct >= 80
        ? "bg-emerald-500"
        : ratePct >= 70
          ? "bg-amber-500"
          : "bg-red-500";

  const handleFilterClick = (key: AttendanceFilter) => {
    if (collapsible && !expanded) {
      setExpanded(true);
      setStatusFilter(key);
      return;
    }
    setStatusFilter((prev) => (prev === key ? "all" : key));
  };

  return (
    <div className="space-y-4">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-hover hover:text-brand-700"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {t("myClasses")}
        </button>
      )}

      {/* Donut Chart Summary Card (click card to expand/collapse session list when collapsible) */}
      <div
        className={cn(
          "relative overflow-hidden rounded-2xl border border-line bg-surface-muted/35 transition-colors",
          collapsible && "hover:border-brand-300",
        )}
      >
        <span
          className={cn(
            "absolute inset-y-3 left-1.5 w-1 rounded-full",
            accentBar,
          )}
          aria-hidden="true"
        />

        <div className="p-4 pl-5 sm:p-5 sm:pl-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {collapsible ? (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="flex min-w-0 flex-1 items-center gap-4 text-left sm:gap-5"
              >
                <AttendanceDonutChart
                  presentCount={presentCount}
                  absentCount={absentCount}
                  ratePct={ratePct}
                  label={t("attendanceRate")}
                />

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-bold text-ink">
                      {cls.className}
                    </h3>
                    <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
                      {t("attendance.Present")}: {presentCount}/{recordedCount}
                    </span>
                  </div>

                  {cls.courseName && (
                    <p className="truncate text-xs text-ink-muted">
                      {cls.courseName}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                    {cls.mentorName && (
                      <span className="inline-flex items-center gap-1">
                        <User
                          className="h-3.5 w-3.5 text-ink-subtle"
                          aria-hidden
                        />
                        {cls.mentorName}
                      </span>
                    )}
                    {dateRange && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarDays
                          className="h-3.5 w-3.5 text-ink-subtle"
                          aria-hidden
                        />
                        {dateRange}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
                <AttendanceDonutChart
                  presentCount={presentCount}
                  absentCount={absentCount}
                  ratePct={ratePct}
                  label={t("attendanceRate")}
                />

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-bold text-ink">
                      {cls.className}
                    </h3>
                    <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
                      {t("attendance.Present")}: {presentCount}/{recordedCount}
                    </span>
                  </div>

                  {cls.courseName && (
                    <p className="truncate text-xs text-ink-muted">
                      {cls.courseName}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                    {cls.mentorName && (
                      <span className="inline-flex items-center gap-1">
                        <User
                          className="h-3.5 w-3.5 text-ink-subtle"
                          aria-hidden
                        />
                        {cls.mentorName}
                      </span>
                    )}
                    {dateRange && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarDays
                          className="h-3.5 w-3.5 text-ink-subtle"
                          aria-hidden
                        />
                        {dateRange}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Right: interactive status counters + optional expand chevron */}
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <div
                role="tablist"
                aria-label={t("attendanceStatus")}
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={expanded && statusFilter === "Present"}
                  onClick={() => handleFilterClick("Present")}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                    expanded && statusFilter === "Present"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-line bg-surface text-ink hover:bg-surface-hover",
                  )}
                >
                  <span className="grid h-6 min-w-6 place-items-center rounded-lg bg-emerald-600 px-1.5 text-xs font-bold tabular-nums text-white">
                    {presentCount}
                  </span>
                  <span>{t("attendance.Present")}</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={expanded && statusFilter === "Absent"}
                  onClick={() => handleFilterClick("Absent")}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                    expanded && statusFilter === "Absent"
                      ? "border-red-300 bg-red-50 text-red-800"
                      : "border-line bg-surface text-ink hover:bg-surface-hover",
                  )}
                >
                  <span className="grid h-6 min-w-6 place-items-center rounded-lg bg-red-500 px-1.5 text-xs font-bold tabular-nums text-white">
                    {absentCount}
                  </span>
                  <span>{t("attendance.Absent")}</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={expanded && statusFilter === "pending"}
                  onClick={() => handleFilterClick("pending")}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                    expanded && statusFilter === "pending"
                      ? "border-brand-300 bg-brand-50 text-brand-800"
                      : "border-line bg-surface text-ink hover:bg-surface-hover",
                  )}
                >
                  <span className="grid h-6 min-w-6 place-items-center rounded-lg bg-slate-200 px-1.5 text-xs font-bold tabular-nums text-ink-muted">
                    {pendingCount}
                  </span>
                  <span>{t("attendancePendingShort")}</span>
                </button>

                {expanded && statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="inline-flex h-10 items-center rounded-xl px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                  >
                    {t("railFilters.all")} ({sessions.length})
                  </button>
                )}
              </div>

              {collapsible && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-label={t("attendanceStatus")}
                  onClick={() => setExpanded((v) => !v)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                >
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 transition-transform",
                      expanded && "rotate-180",
                    )}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Chronological Streak Bar */}
          {sessions.length > 0 && (
            <div className="mt-4 flex items-center gap-1 border-t border-line pt-3.5">
              {sessions.map((s, idx) => {
                const slotNumber = s.classSessionNumber ?? idx + 1;
                const st = normalizeStatus(records.get(s.id)?.status);
                const statusLabel = st
                  ? t(`attendance.${st}`)
                  : t("attendancePendingShort");
                return (
                  <Link
                    key={s.id}
                    to={`/student/classes/${cls.classId}/sessions/${s.id}`}
                    title={`${t("sessionShort", { number: slotNumber })} · ${formatDate(s.sessionDate, "DD/MM/YYYY")} · ${statusLabel}`}
                    aria-label={`${t("sessionShort", { number: slotNumber })} · ${statusLabel}`}
                    className={cn(
                      "h-2.5 min-w-1.5 flex-1 rounded-full transition-transform hover:scale-y-125",
                      st === "Present"
                        ? "bg-emerald-500"
                        : st === "Absent"
                          ? "bg-red-500"
                          : "bg-slate-200",
                    )}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Single-Column Chronological Session List (rendered ONLY when expanded) */}
      {expanded &&
        (visibleSessions.length ? (
          <ul className="space-y-2">
            {visibleSessions.map((s) => {
              const slotNumber =
                s.classSessionNumber ?? sessions.indexOf(s) + 1;
              const record = records.get(s.id);
              const status = normalizeStatus(record?.status);
              const note = record?.note?.trim();

              return (
                <li key={s.id}>
                  <Link
                    to={`/student/classes/${cls.classId}/sessions/${s.id}`}
                    className="group relative flex items-center justify-between gap-4 overflow-hidden rounded-xl border border-line bg-surface py-3 pl-5 pr-4 transition-colors hover:border-brand-300 hover:bg-surface-hover/40"
                  >
                    <span
                      className={cn(
                        "absolute inset-y-2 left-1.5 w-1 rounded-full",
                        status === "Present"
                          ? "bg-emerald-500"
                          : status === "Absent"
                            ? "bg-red-500"
                            : "bg-slate-200",
                      )}
                      aria-hidden="true"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-ink group-hover:text-brand-700">
                          {t("sessionShort", { number: slotNumber })}
                        </span>
                        <span className="text-ink-subtle" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-sm font-medium tabular-nums text-ink-muted">
                          {formatDate(s.sessionDate, "DD/MM/YYYY")}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock
                            className="h-3.5 w-3.5 text-ink-subtle"
                            aria-hidden
                          />
                          {s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}
                        </span>
                        {cls.mentorName && (
                          <span className="inline-flex items-center gap-1">
                            <User
                              className="h-3.5 w-3.5 text-ink-subtle"
                              aria-hidden
                            />
                            {cls.mentorName}
                          </span>
                        )}
                        {note && (
                          <span className="inline-flex min-w-0 max-w-md items-center gap-1 truncate text-ink-subtle">
                            <MessageSquare
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate">{note}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={cn(
                          "hidden min-w-[96px] text-right text-xs font-semibold sm:inline-block",
                          status === "Present"
                            ? "text-emerald-700"
                            : status === "Absent"
                              ? "text-red-700"
                              : "text-ink-muted",
                        )}
                      >
                        {status
                          ? t(`attendance.${status}`)
                          : t("attendancePendingShort")}
                      </span>

                      <span
                        className={cn(
                          "grid h-9 w-9 shrink-0 place-items-center rounded-full",
                          status === "Present"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : status === "Absent"
                              ? "bg-red-500 text-white shadow-xs"
                              : "border border-line bg-surface-muted text-ink-muted",
                        )}
                        aria-hidden="true"
                      >
                        {status === "Present" ? (
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        ) : status === "Absent" ? (
                          <X className="h-4 w-4 stroke-[2.5]" />
                        ) : (
                          <Clock className="h-4 w-4" />
                        )}
                      </span>

                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-8 text-center text-sm text-ink-muted">
            {sessions.length
              ? t("noAttendanceMatches")
              : t("attendanceNoSessions")}
          </div>
        ))}
    </div>
  );
}

export default function StudentAttendanceReport({
  classes,
  initialClassId = null,
  showClassFilter = true,
  prefetchedByClass,
}: {
  classes: ClassOption[];
  initialClassId?: number | null;
  showClassFilter?: boolean;
  prefetchedByClass?: Map<number, Map<number, AttendanceHistoryRow>>;
}) {
  const { user } = useAuth();
  const { t } = useTranslation("classSpace");
  const [selectedClassId, setSelectedClassId] = useState<number | null>(
    showClassFilter
      ? initialClassId
      : (initialClassId ?? classes[0]?.classId ?? null),
  );

  const classIdsKey = classes.map((c) => c.classId).join(",");

  // Load attendance records for all listed classes in parallel (concurrency capped at 3)
  const allAttendance = useApiResource(
    async (signal) => {
      const targetClasses = showClassFilter ? classes : classes.slice(0, 1);
      const map = new Map<number, Map<number, AttendanceHistoryRow>>();
      let cursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(3, targetClasses.length) }, async () => {
          while (cursor < targetClasses.length) {
            const cls = targetClasses[cursor++];
            const rows = await collectPagedItems((pageNumber) =>
              attendanceApi.history(
                cls.classId,
                { pageNumber, pageSize: 100 },
                { signal },
              ),
            );
            map.set(
              cls.classId,
              new Map(
                rows
                  .filter((row) => row.studentId === user?.id)
                  .map((row) => [row.sessionId, row]),
              ),
            );
          }
        }),
      );
      return map;
    },
    [classIdsKey, user?.id, showClassFilter],
    {
      enabled: Boolean(classes.length && user?.id && !prefetchedByClass),
      queryKey: [
        "student-classes-attendance-overview",
        classIdsKey,
        user?.id,
        showClassFilter,
      ],
    },
  );

  if (!classes.length) return <EmptyState title={t("attendanceNoClasses")} />;

  if (!prefetchedByClass && allAttendance.loading) {
    return <SkeletonState rows={4} />;
  }

  if (!prefetchedByClass && allAttendance.error) {
    return (
      <ErrorState error={allAttendance.error} onRetry={allAttendance.reload} />
    );
  }

  const byClass =
    prefetchedByClass ??
    allAttendance.data ??
    new Map<number, Map<number, AttendanceHistoryRow>>();

  // Mode 1: Single-class workspace tab (show Donut summary card ONLY first; click to expand list)
  if (!showClassFilter) {
    const active =
      classes.find((c) => c.classId === (selectedClassId ?? initialClassId)) ??
      classes[0];
    return (
      <section className="min-w-0">
        <ClassAttendanceDetail
          key={active.classId}
          cls={active}
          records={byClass.get(active.classId) ?? new Map()}
          collapsible
          defaultExpanded={false}
        />
      </section>
    );
  }

  // Mode 2: Multi-class overview (My Courses -> Attendance tab)
  // Click any class Donut card to open its detailed chronological attendance list
  const focusedClass = selectedClassId
    ? (classes.find((c) => c.classId === selectedClassId) ?? null)
    : null;

  if (focusedClass) {
    return (
      <section className="min-w-0">
        <ClassAttendanceDetail
          key={focusedClass.classId}
          cls={focusedClass}
          records={byClass.get(focusedClass.classId) ?? new Map()}
          collapsible={false}
          defaultExpanded
          onBack={() => setSelectedClassId(null)}
        />
      </section>
    );
  }

  return (
    <section className="min-w-0">
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {classes.map((cls) => {
          const sessions = sortSessions(cls.sessions);
          const records = byClass.get(cls.classId) ?? new Map();
          const {
            presentCount,
            absentCount,
            recordedCount,
            ratePct,
            dateRange,
          } = computeStats(sessions, records);

          const accentBar =
            ratePct === null
              ? "bg-slate-200"
              : ratePct >= 80
                ? "bg-emerald-500"
                : ratePct >= 70
                  ? "bg-amber-500"
                  : "bg-red-500";

          return (
            <button
              key={cls.classId}
              type="button"
              onClick={() => setSelectedClassId(cls.classId)}
              className="group relative flex w-full flex-col gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 text-left transition-colors hover:border-brand-300 hover:bg-surface-hover/40"
            >
              <span
                className={cn(
                  "absolute inset-y-3 left-1.5 w-1 rounded-full",
                  accentBar,
                )}
                aria-hidden="true"
              />

              <div className="flex w-full items-center gap-4">
                <AttendanceDonutChart
                  presentCount={presentCount}
                  absentCount={absentCount}
                  ratePct={ratePct}
                  label={t("attendanceRate")}
                  size="sm"
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-sm font-bold text-ink group-hover:text-brand-700">
                      {cls.className}
                    </h3>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
                      aria-hidden="true"
                    />
                  </div>

                  {cls.courseName && (
                    <p className="truncate text-xs text-ink-muted">
                      {cls.courseName}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
                    {cls.mentorName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3 text-ink-subtle" aria-hidden />
                        {cls.mentorName}
                      </span>
                    )}
                    {dateRange && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarDays
                          className="h-3 w-3 text-ink-subtle"
                          aria-hidden
                        />
                        {dateRange}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
                      {t("attendance.Present")}: {presentCount}/{recordedCount}
                    </span>
                    {absentCount > 0 && (
                      <span className="inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-red-700">
                        {t("attendance.Absent")}: {absentCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {sessions.length > 0 && (
                <div className="flex w-full items-center gap-1 border-t border-line/70 pt-2.5">
                  {sessions.map((s) => {
                    const st = normalizeStatus(records.get(s.id)?.status);
                    return (
                      <span
                        key={s.id}
                        className={cn(
                          "h-1.5 min-w-1 flex-1 rounded-full",
                          st === "Present"
                            ? "bg-emerald-500"
                            : st === "Absent"
                              ? "bg-red-500"
                              : "bg-slate-200",
                        )}
                      />
                    );
                  })}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
