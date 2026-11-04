import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, fieldControlClassName } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { Attendance } from "@/features/attendance/types";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { vietnamDate, VIETNAM_TIME_ZONE } from "@/shared/utils/vietnamTime";
import { CheckCircle2 } from "lucide-react";
import { ClassAttendanceSummary } from "./ClassAttendanceSummary";

type Props = { sessionId: number; classId: number; isSessionMentor: boolean };
export function SessionStudentsTab(props: Props) {
  const [revision, setRevision] = useState(0);
  const resource = useApiResource(
    (signal) =>
      collectPagedItems((pageNumber) =>
        attendanceApi.list(
          props.sessionId,
          { pageNumber, pageSize: 100 },
          { signal },
        ),
      ),
    [props.sessionId, revision],
    { refetchOnWindowFocus: false },
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error && !resource.data)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  return (
    <AttendanceSheet
      key={`${props.sessionId}:${revision}`}
      {...props}
      rows={resource.data ?? []}
      reload={() => setRevision((v) => v + 1)}
    />
  );
}
function AttendanceSheet({
  sessionId,
  classId,
  isSessionMentor,
  rows: incomingRows,
  reload,
}: Props & { rows: Attendance[]; reload: () => void }) {
  const { t, i18n } = useTranslation();
  const cache = useQueryClient();
  // Keep the original versions while editing, even if a background refetch finishes.
  const [rows] = useState(incomingRows);
  const [marks, setMarks] = useState(() =>
    rows.map((row) => ({ ...row, status: row.isRecorded ? row.status : null })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [page, setPage] = useState(1);
  const [overview, setOverview] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [saved, setSaved] = useState(false);
  const [started] = useState(() => Date.now());
  const [tick, setTick] = useState(() => Date.now());
  const lock = useRef(false);
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const first = rows[0];
  const serverTime = Date.parse(first?.serverNow ?? "") + tick - started;
  const locked =
    !isSessionMentor ||
    rows.some((row) => row.isLocked) ||
    !Number.isFinite(serverTime) ||
    serverTime < Date.parse(first?.editableFrom ?? "") ||
    serverTime >= Date.parse(first?.editableUntil ?? "");
  const dirty =
    !saved &&
    marks.some(
      (m, i) =>
        m.status !== (rows[i].isRecorded ? rows[i].status : null) ||
        (m.note ?? "") !== (rows[i].note ?? ""),
    );
  useEffect(() => {
    const opensAt = Date.parse(first?.editableFrom ?? "");
    const observedAt = Date.parse(first?.serverNow ?? "");
    if (observedAt < opensAt) {
      // Refresh once at opening, independent of the one-second display clock.
      const remaining = opensAt - observedAt - (Date.now() - started);
      const timer = setTimeout(
        reload,
        Math.min(Math.max(0, remaining) + 50, 2_147_483_647),
      );
      return () => clearTimeout(timer);
    }
  }, [first?.editableFrom, first?.serverNow, started, reload]);
  const blocker = useUnsavedChanges(dirty || busy);
  const complete = marks.every(
    (m) => m.status === "Present" || m.status === "Absent",
  );
  // A completed sheet has one shared, mentor-recorded save timestamp. Automatic
  // absence records have no recorder and must not be presented as a completed roll call.
  const completedAt =
    rows.length > 0 &&
    rows.every(
      (row) =>
        row.isRecorded &&
        row.recordedBy != null &&
        row.recordedAt === first?.recordedAt,
    ) &&
    Number.isFinite(Date.parse(first?.recordedAt ?? ""))
      ? first?.recordedAt
      : null;
  const completedToday =
    completedAt &&
    Number.isFinite(serverTime) &&
    vietnamDate(new Date(completedAt)) === vietnamDate(new Date(serverTime));
  const completionDate = completedAt
    ? new Intl.DateTimeFormat(i18n.language, {
        timeZone: VIETNAM_TIME_ZONE,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(new Date(completedAt))
    : "";
  const change = (id: number, patch: Partial<(typeof marks)[number]>) =>
    setMarks((old) =>
      old.map((m) => (m.studentId === id ? { ...m, ...patch } : m)),
    );
  async function save() {
    if (lock.current || locked || !complete) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await attendanceApi.saveSheet(
        sessionId,
        marks.map((m) => ({
          studentId: m.studentId,
          status: m.status as "Present" | "Absent",
          note: m.note?.trim() || null,
          expectedUpdatedAt: m.updatedAt,
        })),
      );
      setSaved(true);
      void cache.invalidateQueries({ queryKey: ["attendance-summary"] });
      reload();
    } catch (e) {
      setError(normalizeApiError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-ink">
          {t("attendanceSheet:title")}
        </h3>
        <Button
          variant="secondary"
          size="sm"
          className="rounded-lg font-medium"
          disabled={busy || dirty}
          onClick={() => setOverview(!overview)}
        >
          {t(overview ? "attendanceSheet:back" : "attendanceSheet:overview")}
        </Button>
      </div>
      {overview ? (
        <ClassAttendanceSummary classId={classId} />
      ) : (
        <>
          <div className="space-y-1" aria-live="polite">
            {completedAt && (
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                <CheckCircle2 size={17} aria-hidden="true" />
                {t(
                  completedToday
                    ? "attendanceSheet:completedToday"
                    : "attendanceSheet:completedOn",
                  { date: completionDate },
                )}
              </p>
            )}
            <p className="text-sm text-ink-muted">
              {t(dirty ? "attendanceSheet:unsaved" : "attendanceSheet:hint")}
            </p>
          </div>
          {error && (
            <>
              <ErrorState error={error} />
              <Button
                variant="secondary"
                size="sm"
                className="rounded-lg font-medium"
                disabled={busy}
                onClick={() => setDiscard(true)}
              >
                {t("attendanceSheet:refresh")}
              </Button>
            </>
          )}
          {!rows.length ? (
            <p>{t("attendanceSheet:empty")}</p>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border border-line bg-surface">
                <ul
                  className="divide-y divide-line"
                  aria-label={t("attendanceSheet:title")}
                >
                  {marks.slice((page - 1) * 10, page * 10).map((row, index) => (
                    <li
                      key={row.studentId}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-2.5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(10rem,16rem)]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="w-6 shrink-0 text-xs tabular-nums text-ink-muted"
                          aria-hidden="true"
                        >
                          {String((page - 1) * 10 + index + 1).padStart(2, "0")}
                        </span>
                        <strong className="min-w-0 break-words text-sm font-medium text-ink">
                          {row.studentName}
                        </strong>
                      </div>
                      <div
                        className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5"
                        role="group"
                        aria-label={row.studentName}
                      >
                        {(["Present", "Absent"] as const).map((status) => (
                          <Button
                            key={status}
                            size="sm"
                            variant="ghost"
                            className={`min-h-8 rounded-md px-2.5 py-1 text-xs font-medium md:min-h-8 [@media(pointer:coarse)]:min-h-11 ${
                              row.status === status
                                ? "bg-brand-100 text-brand-900 hover:bg-brand-100"
                                : "text-ink-muted hover:bg-white hover:text-ink"
                            }`}
                            aria-pressed={row.status === status}
                            disabled={busy || locked}
                            onClick={() => change(row.studentId, { status })}
                          >
                            {t(
                              status === "Present"
                                ? "attendanceSheet:present"
                                : "attendanceSheet:absent",
                            )}
                          </Button>
                        ))}
                        {!row.status && (
                          <span className="sr-only">
                            {t("attendanceSheet:unmarked")}
                          </span>
                        )}
                      </div>
                      <div className="col-span-2 min-w-0 pl-9 lg:col-span-1 lg:pl-0">
                        <Field
                          label={t("attendanceSheet:note")}
                          className="gap-0 [&>div:first-child]:sr-only"
                        >
                          <input
                            className={`${fieldControlClassName} h-8 min-h-8 rounded-md border-line bg-surface-2 px-2.5 py-1 text-xs leading-5 placeholder:text-ink-muted focus:border-brand-500 focus:bg-white [@media(pointer:coarse)]:h-11`}
                            maxLength={255}
                            placeholder={t("attendanceSheet:note")}
                            value={row.note ?? ""}
                            disabled={busy || locked}
                            onChange={(e) =>
                              change(row.studentId, { note: e.target.value })
                            }
                          />
                        </Field>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <Pagination
                page={page}
                totalPages={Math.ceil(rows.length / 10)}
                totalCount={rows.length}
                pageSize={10}
                onChange={setPage}
                disabled={busy}
              />
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p role="status" className="text-sm text-ink-muted">
                  {t("attendanceSheet:marked", {
                    count: marks.filter((m) => m.status).length,
                    total: marks.length,
                  })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {dirty && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="rounded-lg font-medium"
                      disabled={busy}
                      onClick={() => setDiscard(true)}
                    >
                      {t("attendanceSheet:cancel")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="rounded-lg font-medium"
                    disabled={
                      busy || locked || !complete || (!dirty && !!completedAt)
                    }
                    onClick={() => void save()}
                  >
                    {t(
                      busy ? "attendanceSheet:saving" : "attendanceSheet:save",
                    )}
                  </Button>
                </div>
              </div>
              {locked && (
                <p className="text-sm text-ink-muted">
                  {t("attendanceSheet:locked")}
                </p>
              )}
            </>
          )}
        </>
      )}
      <ConfirmDialog
        open={discard || blocker.state === "blocked"}
        title={t("attendanceSheet:discardTitle")}
        description={t("attendanceSheet:discardHint")}
        confirmLabel={t("attendanceSheet:discard")}
        busy={busy}
        onConfirm={() => {
          if (blocker.state === "blocked") blocker.proceed();
          else reload();
        }}
        onCancel={() => {
          setDiscard(false);
          if (blocker.state === "blocked") blocker.reset();
        }}
      />
    </div>
  );
}
