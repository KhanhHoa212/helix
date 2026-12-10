import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, fieldControlClassName } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { Attendance } from "@/features/attendance/types";
import { attendanceStyle } from "@/features/hope-school/components/report/statusStyles";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { cn } from "@/shared/utils/cn";
import { vietnamDate } from "@/shared/utils/vietnamTime";
import { formatDate } from "@/shared/utils/date";
import { toast } from "@/shared/utils/toast";
import { Check, CheckCheck, CheckCircle2, Lock, Users, X } from "lucide-react";

export interface AttendanceRollCallSheetProps {
  sessionId: number;
  /**
   * "mentor": assigned mentor only, within the session start -> midnight Vietnam window.
   * "admin": unlocks once the session starts and stays editable even after the session ends/locks.
   */
  mode: "mentor" | "admin";
  /** Required in mentor mode: whether the signed-in mentor owns this session. */
  isSessionMentor?: boolean;
  /** When true, skips fetching and shows the cancelled-session notice. */
  cancelled?: boolean;
  /** In admin mode, ended sessions remain editable even after the session window closes. */
  ended?: boolean;
  /** Optional extra control placed beside "Mark all present" in the header. */
  headerAction?: (state: { busy: boolean; dirty: boolean }) => ReactNode;
  /** Optional concise note shown under the header when the sheet is editable. */
  editableHint?: string;
  /** Optional override for the lock banner copy. */
  lockedHint?: string;
  /** Optional success toast shown after saving the sheet. */
  savedToast?: string;
  /** Optional callback for extra query cache invalidations after saving. */
  onSaved?: () => void;
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AttendanceRollCallSheet(props: AttendanceRollCallSheetProps) {
  const { t } = useTranslation();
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
    { enabled: !props.cancelled, refetchOnWindowFocus: false },
  );

  if (props.cancelled) {
    return (
      <div className="rounded-2xl border border-line bg-surface-muted/30 px-5 py-10 text-center">
        <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-surface text-ink-muted ring-1 ring-line">
          <Users size={20} aria-hidden="true" />
        </span>
        <p className="m-0 text-sm font-semibold text-ink">
          {tr("hopeRep:cancelledNoAttendance")}
        </p>
      </div>
    );
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error && !resource.data)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;

  return (
    <RollCallSheetBody
      key={`${props.sessionId}:${revision}`}
      {...props}
      rows={resource.data ?? []}
      reload={() => setRevision((v) => v + 1)}
      emptyLabel={t("attendanceSheet:empty")}
    />
  );
}

function RollCallSheetBody({
  sessionId,
  mode,
  isSessionMentor = false,
  ended = false,
  headerAction,
  editableHint,
  lockedHint,
  savedToast,
  onSaved,
  rows: incomingRows,
  reload,
  emptyLabel,
}: AttendanceRollCallSheetProps & {
  rows: Attendance[];
  reload: () => void;
  emptyLabel: string;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  // Keep the original versions while editing, even if a background refetch finishes.
  const [rows] = useState(incomingRows);
  const [marks, setMarks] = useState(() =>
    rows.map((row) => ({ ...row, status: row.isRecorded ? row.status : null })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [page, setPage] = useState(1);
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
  const opensAt = Date.parse(first?.editableFrom ?? "");
  const closesAt = Date.parse(first?.editableUntil ?? "");

  const locked =
    mode === "admin"
      ? !ended &&
        (!Number.isFinite(serverTime) ||
          !Number.isFinite(opensAt) ||
          serverTime < opensAt)
      : !isSessionMentor ||
        rows.some((row) => row.isLocked) ||
        !Number.isFinite(serverTime) ||
        serverTime < opensAt ||
        serverTime >= closesAt;

  const dirty =
    !saved &&
    marks.some(
      (m, i) =>
        m.status !== (rows[i].isRecorded ? rows[i].status : null) ||
        (m.note ?? "") !== (rows[i].note ?? ""),
    );

  useEffect(() => {
    const targetOpen = Date.parse(first?.editableFrom ?? "");
    const observedAt = Date.parse(first?.serverNow ?? "");
    if (observedAt < targetOpen) {
      // Refresh once at opening, independent of the one-second display clock.
      const remaining = targetOpen - observedAt - (Date.now() - started);
      const timer = setTimeout(
        reload,
        Math.min(Math.max(0, remaining) + 50, 2_147_483_647),
      );
      return () => clearTimeout(timer);
    }
  }, [first?.editableFrom, first?.serverNow, started, reload]);

  const blocker = useUnsavedChanges(dirty || busy);
  const presentCount = marks.filter((m) => m.status === "Present").length;
  const absentCount = marks.filter((m) => m.status === "Absent").length;
  const markedCount = presentCount + absentCount;
  const unmarkedCount = marks.length - markedCount;
  const complete = marks.length > 0 && markedCount === marks.length;
  const allPresent = marks.length > 0 && presentCount === marks.length;
  const progressPercent =
    marks.length > 0 ? Math.round((markedCount / marks.length) * 100) : 0;

  // A completed sheet has one shared, staff-recorded save timestamp. Automatic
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
  // One date order (DD/MM/YYYY, Vietnam time) for every language.
  const completionDate = completedAt ? formatDate(completedAt) : "";

  const change = (id: number, patch: Partial<(typeof marks)[number]>) =>
    setMarks((old) =>
      old.map((m) => (m.studentId === id ? { ...m, ...patch } : m)),
    );

  const markAllPresent = () => {
    if (busy || locked) return;
    setMarks((old) => old.map((m) => ({ ...m, status: "Present" })));
  };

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
      onSaved?.();
      if (savedToast) toast.success(savedToast);
      reload();
    } catch (e) {
      setError(normalizeApiError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const lockBannerCopy =
    lockedHint ??
    (mode === "admin"
      ? tr("admin:classWorkspace.attendanceNotStarted")
      : t("attendanceSheet:locked"));

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-base font-bold text-ink">
              {t("attendanceSheet:title")}
            </h3>
            {rows.length > 0 ? (
              <span className="inline-flex h-6 items-center rounded-full border border-line bg-surface-muted px-2.5 text-xs font-semibold tabular-nums text-ink-muted">
                {rows.length}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!locked && rows.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                icon={CheckCheck}
                className="rounded-xl font-medium"
                disabled={busy || allPresent}
                onClick={markAllPresent}
              >
                {t("attendanceSheet:markAllPresent")}
              </Button>
            ) : null}
            {headerAction?.({ busy, dirty })}
          </div>
        </div>
        {!locked && editableHint && rows.length > 0 ? (
          <p className="m-0 text-xs text-ink-muted">{editableHint}</p>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-muted/45 px-3.5 py-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-emerald-700">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-emerald-500"
              />
              {t("attendanceSheet:present")}: {presentCount}
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-rose-700">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-rose-500"
              />
              {t("attendanceSheet:absent")}: {absentCount}
            </span>
            {unmarkedCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums text-ink-muted">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-line-dark"
                />
                {t("attendanceSheet:unmarked")}: {unmarkedCount}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dirty ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-amber-500"
                />
                {t("attendanceSheet:unsavedBadge")}
              </span>
            ) : completedAt ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={13} aria-hidden="true" />
                {t(
                  completedToday
                    ? "attendanceSheet:completedToday"
                    : "attendanceSheet:completedOn",
                  { date: completionDate },
                )}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {locked && rows.length > 0 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-5 text-amber-800">
          <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <p className="m-0">{lockBannerCopy}</p>
        </div>
      ) : null}

      {error && (
        <div className="space-y-2">
          <ErrorState error={error} />
          <Button
            variant="secondary"
            size="sm"
            className="rounded-xl font-medium"
            disabled={busy}
            onClick={() => setDiscard(true)}
          >
            {t("attendanceSheet:refresh")}
          </Button>
        </div>
      )}

      {!rows.length ? (
        <div className="rounded-2xl border border-line bg-surface-muted/30 px-5 py-10 text-center">
          <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-surface text-ink-muted ring-1 ring-line">
            <Users size={20} aria-hidden="true" />
          </span>
          <p className="m-0 text-sm font-semibold text-ink">{emptyLabel}</p>
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="hidden grid-cols-[minmax(0,1fr)_auto_minmax(11rem,17rem)] items-center gap-3 border-b border-line bg-surface-muted/55 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted lg:grid">
              <span>{t("attendanceSheet:studentHeader")}</span>
              <span className="w-[168px] text-center">
                {t("attendanceSheet:statusHeader")}
              </span>
              <span>{t("attendanceSheet:noteHeader")}</span>
            </div>
            <ul
              className="m-0 list-none divide-y divide-line p-0"
              aria-label={t("attendanceSheet:title")}
            >
              {marks.slice((page - 1) * 10, page * 10).map((row, index) => {
                const isPresent = row.status === "Present";
                const isAbsent = row.status === "Absent";
                const legacyStatus =
                  row.status === "Late" || row.status === "Excused"
                    ? row.status
                    : null;
                return (
                  <li
                    key={row.studentId}
                    className={cn(
                      "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-2.5 transition-colors lg:grid-cols-[minmax(0,1fr)_auto_minmax(11rem,17rem)]",
                      isAbsent
                        ? "bg-rose-500/[0.08] hover:bg-rose-500/[0.12]"
                        : "hover:bg-surface-hover/50",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="w-5 shrink-0 text-xs font-medium tabular-nums text-ink-subtle"
                        aria-hidden="true"
                      >
                        {String((page - 1) * 10 + index + 1).padStart(2, "0")}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold",
                          isPresent
                            ? "bg-emerald-500/15 text-emerald-700"
                            : isAbsent
                              ? "bg-rose-500/15 text-rose-600"
                              : "bg-brand-50 text-brand-700",
                        )}
                      >
                        {initialsOf(row.studentName)}
                      </span>
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <strong className="min-w-0 truncate text-sm font-semibold text-ink">
                          {row.studentName}
                        </strong>
                        {legacyStatus ? (
                          <span
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${attendanceStyle[legacyStatus].tone}`}
                          >
                            {tr(attendanceStyle[legacyStatus].key)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div
                      className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-muted/70 p-0.5"
                      role="group"
                      aria-label={row.studentName}
                    >
                      {(["Present", "Absent"] as const).map((status) => {
                        const active = row.status === status;
                        const presentBtn = status === "Present";
                        return (
                          <button
                            key={status}
                            type="button"
                            aria-pressed={active}
                            disabled={busy || locked}
                            onClick={() => change(row.studentId, { status })}
                            className={cn(
                              "inline-flex min-h-8 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-55 [@media(pointer:coarse)]:min-h-11",
                              active
                                ? presentBtn
                                  ? "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700"
                                  : "bg-rose-600 text-white shadow-xs hover:bg-rose-700"
                                : presentBtn
                                  ? "text-ink-muted hover:bg-surface hover:text-emerald-700"
                                  : "text-ink-muted hover:bg-surface hover:text-rose-700",
                            )}
                          >
                            {presentBtn ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <X size={13} aria-hidden="true" />
                            )}
                            {t(
                              presentBtn
                                ? "attendanceSheet:present"
                                : "attendanceSheet:absent",
                            )}
                          </button>
                        );
                      })}
                      {!row.status && (
                        <span className="sr-only">
                          {t("attendanceSheet:unmarked")}
                        </span>
                      )}
                    </div>

                    <div className="col-span-2 min-w-0 pl-7 lg:col-span-1 lg:pl-0">
                      <Field
                        label={t("attendanceSheet:note")}
                        className="gap-0 [&>div:first-child]:sr-only"
                      >
                        <input
                          className={`${fieldControlClassName} h-8 min-h-8 rounded-xl border-line bg-surface-muted/60 px-2.5 py-1 text-xs leading-5 placeholder:text-ink-subtle focus:border-brand-500 focus:bg-surface [@media(pointer:coarse)]:h-11`}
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
                );
              })}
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

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <p
                role="status"
                className="m-0 text-xs font-semibold tabular-nums text-ink-muted"
              >
                {t("attendanceSheet:marked", {
                  count: markedCount,
                  total: marks.length,
                })}
              </p>
              <div
                aria-hidden="true"
                className="h-1.5 w-24 overflow-hidden rounded-full bg-line"
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {dirty && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-xl font-medium"
                  disabled={busy}
                  onClick={() => setDiscard(true)}
                >
                  {t("attendanceSheet:cancel")}
                </Button>
              )}
              <Button
                size="sm"
                className="rounded-xl px-4 font-semibold"
                disabled={
                  busy || locked || !complete || (!dirty && !!completedAt)
                }
                onClick={() => void save()}
              >
                {t(busy ? "attendanceSheet:saving" : "attendanceSheet:save")}
              </Button>
            </div>
          </div>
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
