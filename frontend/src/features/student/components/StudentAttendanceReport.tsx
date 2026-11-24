import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, X } from "lucide-react";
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
  const columns: DataTableColumn<Session>[] = [
    {
      key: "slot",
      label: t("classLessons"),
      render: (s) => (
        <span className="font-semibold">
          {t("sessionShort", {
            number: s.classSessionNumber ?? sessions.indexOf(s) + 1,
          })}
        </span>
      ),
    },
    {
      key: "date",
      label: t("sessionDate"),
      render: (s) => formatDate(s.sessionDate, "ddd, DD/MM/YYYY"),
    },
    {
      key: "time",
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
        const status = records.get(s.id)?.status;
        const badgeStyle =
          status === "Present"
            ? "bg-emerald-50 text-emerald-700"
            : status === "Absent"
              ? "bg-red-50 text-red-700"
              : status === "Late"
                ? "bg-amber-50 text-amber-800"
                : status === "Excused"
                  ? "bg-sky-50 text-sky-700"
                  : "bg-surface-muted text-ink-muted";
        return (
          <span
            className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${badgeStyle}`}
          >
            {status === "Present" && <Check size={14} aria-hidden />}
            {status === "Absent" && <X size={14} aria-hidden />}
            {status ? t(`attendance.${status}`) : t("attendance.pending")}
          </span>
        );
      },
    },
    {
      key: "note",
      label: t("sessionNotes"),
      render: (s) => (
        <p className="max-w-sm whitespace-pre-wrap break-words text-sm text-ink-muted">
          {records.get(s.id)?.note || "—"}
        </p>
      ),
    },
    {
      key: "open",
      label: "",
      render: (s) => (
        <Link
          className="inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold text-brand-800 hover:bg-brand-50"
          to={`/student/classes/${active.classId}/sessions/${s.id}`}
        >
          {t("openMaterialSlot")}
        </Link>
      ),
    },
  ];
  return (
    <section className="min-w-0 space-y-4">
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
            onChange={(value) => setSelected(Number(value))}
            className="w-full sm:w-64"
          />
        )}
      </div>
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          {(() => {
            const recordedCount = sessions.filter((s) =>
              records.has(s.id),
            ).length;
            const attendedCount = sessions.filter((s) => {
              const st = records.get(s.id)?.status;
              return st === "Present" || st === "Late";
            }).length;
            const rateLabel =
              recordedCount > 0
                ? `${Math.round((attendedCount / recordedCount) * 100)}%`
                : "—";
            return (
              <dl className="flex flex-wrap gap-x-6 gap-y-2 border-y border-line py-3 text-sm">
                <div className="flex items-center gap-2">
                  <dt className="text-ink-muted">{t("attendanceRate")}</dt>
                  <dd className="font-semibold tabular-nums text-brand-700">
                    {rateLabel}
                  </dd>
                </div>
                {(
                  ["Present", "Absent", "Late", "Excused", "pending"] as const
                ).map((status) => (
                  <div key={status} className="flex items-center gap-2">
                    <dt className="text-ink-muted">
                      {t(`attendance.${status}`)}
                    </dt>
                    <dd className="font-semibold tabular-nums text-ink">
                      {
                        sessions.filter((s) =>
                          status === "pending"
                            ? !records.has(s.id)
                            : records.get(s.id)?.status === status,
                        ).length
                      }
                    </dd>
                  </div>
                ))}
              </dl>
            );
          })()}
          <DataTable
            rows={sessions}
            columns={columns}
            emptyTitle={t("attendanceNoSessions")}
          />
        </>
      )}
    </section>
  );
}
