import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, X } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui";
import { SelectControl } from "@/components/common/SelectControl";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useAuth } from "@/features/auth/AuthContext";
import { useApiResource } from "@/shared/hooks/useApiResource";
import type { Session } from "@/features/sessions/types";
import type { AttendanceHistoryRow } from "@/features/attendance/types";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";

interface ClassOption {
  classId: number;
  className: string;
  mentorName: string;
  sessions: Session[];
}
export default function StudentAttendanceReport({
  classes,
  initialClassId = null,
  showClassFilter = true,
}: {
  classes: ClassOption[];
  initialClassId?: number | null;
  showClassFilter?: boolean;
}) {
  const { user } = useAuth();
  const { t } = useTranslation("classSpace");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<number | null>(null);
  const active =
    classes.find((c) => c.classId === (selected ?? initialClassId)) ||
    classes[0];
  const resource = useApiResource(
    async (signal) => {
      const rows = await collectPagedItems((pageNumber) =>
        attendanceApi.history(
          active!.classId,
          { pageNumber, pageSize: 100 },
          { signal },
        ),
      );
      return new Map(
        rows
          .filter((row) => row.studentId === user?.id)
          .map((row) => [row.sessionId, row]),
      );
    },
    [active?.classId, user?.id],
    {
      enabled: Boolean(active && user?.id),
      queryKey: ["student-class-attendance", active?.classId, user?.id],
    },
  );
  if (!active) return <EmptyState title={t("attendanceNoClasses")} />;
  const sessions = [...active.sessions]
    .filter((s) => s.status !== "Cancelled")
    .sort(
      (a, b) =>
        a.sessionDate.localeCompare(b.sessionDate) ||
        a.startTime.localeCompare(b.startTime) ||
        a.id - b.id,
    );
  const records = resource.data ?? new Map<number, AttendanceHistoryRow>();
  const normalizeStatus = (
    status?: AttendanceHistoryRow["status"],
  ): "Present" | "Absent" | undefined =>
    status === "Present" || status === "Late"
      ? "Present"
      : status === "Absent" || status === "Excused"
        ? "Absent"
        : undefined;
  const visibleSessions = sessions.filter(
    (s) =>
      statusFilter === "all" ||
      (statusFilter === "pending"
        ? !records.has(s.id)
        : normalizeStatus(records.get(s.id)?.status) === statusFilter),
  );
  const columns: DataTableColumn<Session>[] = [
    {
      key: "slot",
      label: t("classLessons"),
      render: (s) => (
        <div className="font-semibold text-ink">
          {t("sessionShort", {
            number: s.classSessionNumber ?? sessions.indexOf(s) + 1,
          })}
          <p className="mt-1 text-xs font-normal text-ink-muted sm:hidden">
            {formatDate(s.sessionDate, "DD/MM/YYYY")}
            <br />
            {s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}
          </p>
        </div>
      ),
    },
    {
      key: "date",
      className: "hidden sm:table-cell",
      headerClassName: "hidden sm:table-cell",
      label: t("sessionDate"),
      render: (s) => (
        <div>
          {formatDate(s.sessionDate, "ddd, DD/MM/YYYY")}
          <p className="mt-1 text-xs md:hidden">
            {s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}
          </p>
        </div>
      ),
    },
    {
      key: "time",
      className: "hidden md:table-cell",
      headerClassName: "hidden md:table-cell",
      label: t("sessionTime"),
      render: (s) => (
        <span className="whitespace-nowrap tabular-nums">
          {s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}
        </span>
      ),
    },
    {
      key: "status",
      label: t("attendanceStatus"),
      render: (s) => {
        const status = normalizeStatus(records.get(s.id)?.status);
        const badgeStyle =
          status === "Present"
            ? "bg-emerald-50 text-emerald-700"
            : status === "Absent"
              ? "bg-red-50 text-red-700"
              : "bg-surface-muted text-ink-muted";
        return (
          <div>
            <span
              title={
                status ? t(`attendance.${status}`) : t("attendance.pending")
              }
              className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${badgeStyle}`}
            >
              {status === "Present" && <Check size={14} aria-hidden />}
              {status === "Absent" && <X size={14} aria-hidden />}
              {status ? t(`attendance.${status}`) : t("attendancePendingShort")}
            </span>
            {records.get(s.id)?.note && (
              <p className="mt-1 max-w-48 whitespace-pre-wrap break-words text-xs text-ink-muted lg:hidden">
                {records.get(s.id)?.note}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "note",
      className: "hidden lg:table-cell",
      headerClassName: "hidden lg:table-cell",
      label: t("attendanceNote"),
      render: (s) => (
        <p className="max-w-sm whitespace-pre-wrap break-words text-sm text-ink-muted">
          {records.get(s.id)?.note || "—"}
        </p>
      ),
    },
    {
      key: "open",
      label: t("openMaterialSlot"),
      align: "right",
      render: (s) => (
        <Link
          aria-label={`${t("openMaterialSlot")}: ${t("sessionShort", { number: s.classSessionNumber ?? sessions.indexOf(s) + 1 })}`}
          className="inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold text-brand-800 hover:bg-brand-50"
          to={`/student/classes/${active.classId}/sessions/${s.id}`}
        >
          <span className="hidden sm:inline">{t("openMaterialSlot")}</span>
          <ArrowUpRight size={14} className="ml-1" aria-hidden />
        </Link>
      ),
    },
  ];
  return (
    <section className="min-w-0 space-y-4">
      {showClassFilter && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink">
              {active.className}
            </h3>
            <p className="mt-1 text-sm text-ink-muted">{active.mentorName}</p>
          </div>
          {showClassFilter && classes.length > 1 && (
            <SelectControl
              label={t("switchClass")}
              value={String(active.classId)}
              options={classes.map((c) => ({
                value: String(c.classId),
                label: c.className,
              }))}
              onChange={(value) => {
                setSelected(Number(value));
                setStatusFilter("all");
              }}
              className="w-full sm:w-64"
            />
          )}
        </div>
      )}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-line">
            <div
              className="grid grid-cols-2 divide-x divide-line bg-surface-muted/60 sm:grid-cols-4"
              role="group"
              aria-label={t("attendanceStatus")}
            >
              {(["all", "Present", "Absent", "pending"] as const).map(
                (status) => {
                  const count =
                    status === "all"
                      ? sessions.length
                      : sessions.filter((s) =>
                          status === "pending"
                            ? !records.has(s.id)
                            : normalizeStatus(records.get(s.id)?.status) ===
                              status,
                        ).length;
                  return (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={statusFilter === status}
                      onClick={() => setStatusFilter(status)}
                      className={`relative min-w-0 px-4 py-3 text-left transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 ${statusFilter === status ? "bg-brand-50 after:absolute after:inset-x-4 after:bottom-0 after:h-0.5 after:bg-brand-600" : ""}`}
                    >
                      <span className="block text-xs text-ink-muted">
                        {status === "all"
                          ? t("allLessons")
                          : status === "pending"
                            ? t("attendancePendingShort")
                            : t(`attendance.${status}`)}
                      </span>
                      <span
                        className={`mt-1 block text-xl font-semibold tabular-nums ${status === "Absent" && count ? "text-red-700" : status === "Present" && count ? "text-emerald-700" : "text-ink"}`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                },
              )}
            </div>
          </div>
          {(() => {
            const recordedCount = sessions.filter((s) =>
              records.has(s.id),
            ).length;
            const attendedCount = sessions.filter(
              (s) => normalizeStatus(records.get(s.id)?.status) === "Present",
            ).length;
            const rateLabel =
              recordedCount > 0
                ? `${Math.round((attendedCount / recordedCount) * 100)}%`
                : "—";
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <p>{t("attendanceRecordedHint")}</p>
                <p className="font-medium tabular-nums">
                  {t("attendanceRate")}:{" "}
                  <strong className="text-brand-700">{rateLabel}</strong>
                </p>
              </div>
            );
          })()}
          <div className="overflow-hidden rounded-xl border border-line [&_table]:min-w-0 [&_th]:bg-surface-muted [&_th]:text-xs [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal [&_td]:h-14 [&_td]:py-2.5">
            {visibleSessions.length ? (
              <DataTable
                rows={visibleSessions}
                columns={columns}
                emptyTitle={t("attendanceNoSessions")}
                emptyText=""
              />
            ) : (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">
                {sessions.length
                  ? t("noAttendanceMatches")
                  : t("attendanceNoSessions")}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
