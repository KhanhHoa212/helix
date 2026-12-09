import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  User,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { Button, Field, Modal, StatusBadge } from "@/components/ui";
import ClassScheduleDialog from "@/features/coordinator/components/ClassScheduleDialog";
import {
  ClassResourceBank,
  SessionAcademicDetails,
} from "@/features/coordinator/components/SessionAcademicDetails";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import type { ClassDetail } from "@/features/coordinator/types";
import {
  formatAcademicMessage,
  type AcademicError,
  type AcademicFeedback as FeedbackMessage,
} from "@/features/coordinator/utils/academicMessage";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import {
  matchesSlot,
  useTimetableConfiguration,
} from "@/features/sessions/api/timetableApi";
import CancelSessionDialog from "@/features/sessions/components/CancelSessionDialog";
import TimetableSlotSelect from "@/features/sessions/components/TimetableSlotSelect";
import type { Session, SessionOption } from "@/features/sessions/types";
import {
  compactDate,
  sessionInstant,
  shortDayMonth,
  shortMonthLabel,
  useNow,
  vnDateKey,
} from "@/features/student/home/homeTime";
import { normalizeApiError } from "@/shared/api/apiError";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { dayjs } from "@/shared/utils/date";
import { toast } from "@/shared/utils/toast";

type RailFilter = "all" | "past" | "upcoming";

interface SessionScheduleForm {
  mentorId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink: string;
  notes: string;
}

interface ClassSessionsTabProps {
  classDetail: ClassDetail;
  onFeedback: (msg: FeedbackMessage) => void;
  onGoToSetup: () => void;
  onGenerateSessions: () => void;
}

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line-dark bg-surface text-ink transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-45";

const isMeetingLink = (link?: string | null) =>
  Boolean(link && /^https?:\/\//i.test(link));

function displayHostPath(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
}

// ─── Contextual empty state ───────────────────────────────────────────────────
function NoSessionsState({
  classDetail,
  onGoToSetup,
  onGenerateSessions,
  onAddSession,
}: {
  classDetail: ClassDetail;
  onGoToSetup: () => void;
  onGenerateSessions: () => void;
  onAddSession: () => void;
}) {
  const { t } = useTranslation();
  const hasMentor = Boolean(classDetail.mentor);
  const hasSchedule = Boolean(classDetail.scheduleSlots?.length);
  const hasBasicInfo = Boolean(classDetail.startDate && classDetail.endDate);
  const operational =
    classDetail.courseStatus === "Active" &&
    classDetail.programStatus !== "Completed" &&
    classDetail.programStatus !== "Archived" &&
    (classDetail.status === "Upcoming" || classDetail.status === "InProgress");

  const allReady = hasMentor && hasSchedule && hasBasicInfo;

  return (
    <div className="flex min-w-0 flex-col items-center justify-center px-4 py-14 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-muted text-ink-muted/60">
        <CalendarClock size={28} strokeWidth={1.3} />
      </div>
      <h3 className="mt-4 text-base font-bold text-ink">
        {t("academic:classSessions.none")}
      </h3>

      {!operational ? (
        <p className="mt-2 max-w-sm text-sm text-ink-muted">
          {t("academic:classSessions.historyHelp")}
        </p>
      ) : classDetail.hasDeliveryStarted ? (
        <>
          <p className="mt-2 max-w-sm text-sm text-ink-muted">
            {t("academic:classSessions.startedHint")}
          </p>
          {hasBasicInfo && (
            <Button className="mt-4" icon={Plus} onClick={onAddSession}>
              {t("academic:classSessions.add")}
            </Button>
          )}
        </>
      ) : allReady && classDetail.canGenerateSessions ? (
        <>
          <p className="mt-2 max-w-sm text-sm text-ink-muted">
            {t("academic:classSessions.readyHint")}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <Button icon={CalendarDays} onClick={onGenerateSessions}>
              {t("academic:classSessions.generate")}
            </Button>
            <Button variant="secondary" icon={Plus} onClick={onAddSession}>
              {t("academic:classSessions.addOneInstead")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 max-w-sm text-sm text-ink-muted">
            {t("academic:classSessions.completeSetup")}
          </p>
          <div className="mt-4 rounded-xl border border-line bg-surface-muted/50 px-5 py-4 text-left text-sm text-ink">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t("academic:classSessions.stillNeeded")}
            </div>
            <ul className="space-y-2">
              {!hasBasicInfo && (
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  {t("academic:classSessions.setDates")}
                </li>
              )}
              {!hasMentor && (
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  {t("academic:classSessions.assignMentor")}
                </li>
              )}
              {!hasSchedule && (
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  {t("academic:classSessions.configureWeekly")}
                </li>
              )}
            </ul>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <Button icon={ArrowRight} onClick={onGoToSetup}>
              {t("academic:classSessions.goSetup")}
            </Button>
            {hasBasicInfo && hasMentor && (
              <Button variant="secondary" icon={Plus} onClick={onAddSession}>
                {t("academic:classSessions.addSingle")}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Session schedule editor fields ───────────────────────────────────────────
function SessionEditorFields({
  form,
  startDate,
  endDate,
  showNotes = false,
  mentors,
  mentorLoading,
  disabled = false,
  onChange,
}: {
  form: SessionScheduleForm;
  startDate?: string | null;
  endDate?: string | null;
  showNotes?: boolean;
  mentors: SessionOption[];
  mentorLoading: boolean;
  disabled?: boolean;
  onChange: (next: SessionScheduleForm) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset
      disabled={disabled}
      className="m-0 grid min-w-0 grid-cols-1 gap-4 border-0 p-0 sm:grid-cols-2 [&_input]:min-w-0 [&_input]:text-base [&_select]:text-base [&_textarea]:text-base md:[&_input]:text-sm md:[&_select]:text-sm md:[&_textarea]:text-sm"
    >
      <legend className="sr-only">
        {t("academic:classSessions.scheduleAria")}
      </legend>
      <div className="sm:col-span-2">
        <Field label={t("academic:classSessions.mentor")} required>
          <select
            value={form.mentorId}
            disabled={mentorLoading}
            onChange={(event) =>
              onChange({ ...form, mentorId: event.target.value })
            }
          >
            <option value="">
              {mentorLoading
                ? t("academic:classes.loadingMentors")
                : t("academic:classSessions.selectMentor")}
            </option>
            {mentors.map((mentor) => (
              <option key={mentor.id} value={mentor.id}>
                {mentor.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="mt-1 text-xs text-ink-muted">
          {t("academic:classSessions.mentorHint")}
        </p>
      </div>
      <Field label={t("academic:classSessions.date")} required>
        <input
          type="date"
          min={startDate || undefined}
          max={endDate || undefined}
          value={form.sessionDate}
          onChange={(event) =>
            onChange({ ...form, sessionDate: event.target.value })
          }
        />
      </Field>
      <Field label={t("academic:classSessions.schoolSlot")} required>
        <TimetableSlotSelect
          startTime={form.startTime}
          endTime={form.endTime}
          onChange={(startTime, endTime) =>
            onChange({ ...form, startTime, endTime })
          }
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label={t("academic:classSessions.meetingUrl")}>
          <input
            type="url"
            value={form.meetingLink}
            placeholder="https://meet.google.com/..."
            onChange={(event) =>
              onChange({ ...form, meetingLink: event.target.value })
            }
          />
        </Field>
      </div>
      {showNotes && (
        <div className="sm:col-span-2">
          <Field label={t("academic:classSessions.notes")}>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) =>
                onChange({ ...form, notes: event.target.value })
              }
            />
          </Field>
        </div>
      )}
      {form.startTime && form.endTime && form.startTime >= form.endTime && (
        <p className="text-xs font-medium text-red-600 sm:col-span-2">
          {t("academic:classSessions.timeOrder")}
        </p>
      )}
    </fieldset>
  );
}

// ─── 1:1 Student SessionRail (neutral rings for upcoming, smooth non-jumping scroll) ──
function CoordinatorSessionRail({
  slots,
  cancelledCount,
  includeCancelled,
  onToggleCancelled,
  currentId,
  now,
  dayLabels,
  doneCount,
  totalActive,
  percent,
  onSelect,
}: {
  slots: Session[];
  cancelledCount: number;
  includeCancelled: boolean;
  onToggleCancelled: () => void;
  currentId: number | null;
  now: number;
  dayLabels: { today: string; tomorrow: string; yesterday: string };
  doneCount: number;
  totalActive: number;
  percent: number;
  onSelect: (s: Session) => void;
}) {
  const { t } = useTranslation("classSpace");
  const { t: ta } = useTranslation("academic");
  const [filter, setFilter] = useState<RailFilter>("all");
  const today = vnDateKey(now);

  const shown = slots.filter((s) => {
    if (!includeCancelled && s.status === "Cancelled") return false;
    const past = s.status === "Done" || sessionInstant(s, "end") <= now;
    return filter === "all" || (filter === "past" ? past : !past);
  });
  const months = [...new Set(shown.map((s) => s.sessionDate.slice(0, 7)))];

  const desktopRailRef = useRef<HTMLDivElement>(null);
  const mobileRailRef = useRef<HTMLDivElement>(null);
  const hasCenteredInitialRef = useRef(false);

  // Adjust ONLY the rail's own scroll offset (never scroll outer page); never jump visible items.
  useEffect(() => {
    if (!slots.length || !currentId) return;
    const isInitial = !hasCenteredInitialRef.current;
    hasCenteredInitialRef.current = true;

    const syncContainer = (box: HTMLDivElement | null, horizontal: boolean) => {
      if (!box || box.clientWidth === 0 || box.clientHeight === 0) return;
      const el = box.querySelector<HTMLElement>('[aria-current="page"]');
      if (!el) return;
      const br = box.getBoundingClientRect();
      const er = el.getBoundingClientRect();

      if (horizontal) {
        if (isInitial) {
          box.scrollLeft += er.left - br.left - (br.width - er.width) / 2;
        } else if (er.left < br.left + 8) {
          box.scrollLeft -= br.left + 8 - er.left;
        } else if (er.right > br.right - 8) {
          box.scrollLeft += er.right - (br.right - 8);
        }
      } else if (isInitial) {
        box.scrollTop += er.top - br.top - (br.height - er.height) / 2;
      } else if (er.top < br.top + 8) {
        box.scrollTop -= br.top + 8 - er.top;
      } else if (er.bottom > br.bottom - 8) {
        box.scrollTop += er.bottom - (br.bottom - 8);
      }
    };

    syncContainer(desktopRailRef.current, false);
    syncContainer(mobileRailRef.current, true);
  }, [currentId, slots.length]);

  const row = (s: Session, compact = false) => {
    const isCancelled = s.status === "Cancelled";
    const past =
      !isCancelled && (s.status === "Done" || sessionInstant(s, "end") <= now);
    const active = s.id === currentId;
    const isToday = s.sessionDate === today;
    const n = s.classSessionNumber ?? slots.indexOf(s) + 1;
    const shortDate = compactDate(s.sessionDate, now, dayLabels, false);

    if (compact) {
      return (
        <button
          key={s.id}
          type="button"
          onClick={() => onSelect(s)}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative flex shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-xs transition-colors",
            active
              ? "border-brand-600 bg-brand-50 font-semibold text-brand-700"
              : "border-line bg-surface text-ink-muted hover:bg-surface-hover",
          )}
        >
          <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
            {past && <Check className="h-3 w-3 text-emerald-700" aria-hidden />}
            {isCancelled && <X className="h-3 w-3 text-red-700" aria-hidden />}
            {shortDayMonth(s.sessionDate)}
          </span>
          <span>{t("sessionShort", { number: n })}</span>
        </button>
      );
    }

    return (
      <button
        key={s.id}
        type="button"
        onClick={() => onSelect(s)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors",
          active
            ? "border-line-dark bg-surface-muted shadow-xs"
            : "border-transparent hover:bg-surface-hover",
        )}
      >
        {active && (
          <span
            className="absolute inset-y-2 left-0.5 w-1 rounded-full bg-brand-600"
            aria-hidden="true"
          />
        )}
        <span
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-full",
            past
              ? "bg-emerald-600 text-white"
              : isCancelled
                ? "bg-red-500 text-white"
                : active
                  ? "border-[1.5px] border-ink bg-surface text-xs font-bold text-ink"
                  : "border border-line-dark bg-surface text-xs font-semibold text-ink-muted",
          )}
        >
          {past ? (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          ) : isCancelled ? (
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <span className="tabular-nums">{n}</span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-sm font-semibold leading-tight text-ink",
              isCancelled && "line-through opacity-65",
            )}
          >
            {t("sessionShort", { number: n })}
          </span>
          <span className="mt-0.5 block truncate text-xs leading-tight tabular-nums text-ink-muted">
            {isToday && !past && !isCancelled ? (
              <span className="font-semibold text-amber-700">
                {t("today")} · {s.startTime.slice(0, 5)}
              </span>
            ) : (
              `${shortDate} · ${s.startTime.slice(0, 5)}`
            )}
          </span>
        </span>
      </button>
    );
  };

  return (
    <aside
      aria-label={t("railTitle")}
      className="w-full min-w-0 shrink-0 self-start rounded-2xl border border-line bg-surface p-3.5 min-[900px]:sticky min-[900px]:top-2 min-[900px]:w-64"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{t("railTitle")}</h2>
        <span className="text-xs font-medium tabular-nums text-ink-muted">
          {t("railProgress", { done: doneCount, total: totalActive })}
        </span>
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-brand-600"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div
        role="tablist"
        aria-label={t("railFilter")}
        className="mt-3 grid grid-cols-3 rounded-xl bg-surface-muted p-1 text-xs font-semibold"
      >
        {(["all", "past", "upcoming"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              "min-h-7 rounded-lg px-1 py-1 transition-colors",
              filter === key
                ? "bg-surface text-ink shadow-sm"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {t(`railFilters.${key}`)}
          </button>
        ))}
      </div>

      {cancelledCount > 0 && (
        <button
          type="button"
          onClick={onToggleCancelled}
          className={cn(
            "mt-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
            includeCancelled
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-line bg-surface-muted/40 text-ink-muted hover:text-ink",
          )}
        >
          <span>
            {ta("classSessions.cancelledTab", { count: cancelledCount })}
          </span>
          <span>{includeCancelled ? "×" : "+"}</span>
        </button>
      )}

      {shown.length === 0 ? (
        <p className="mt-4 text-center text-xs text-ink-muted">
          {t("railEmpty")}
        </p>
      ) : (
        <>
          <div
            ref={mobileRailRef}
            data-rail-scroll
            className="scrollbar-none relative mt-3 flex gap-2 overflow-x-auto pb-1 min-[900px]:hidden"
          >
            {shown.map((s) => row(s, true))}
          </div>
          <div
            ref={desktopRailRef}
            data-rail-scroll
            className="scrollbar-hover relative mt-3 hidden max-h-[calc(100dvh-16rem)] space-y-3 overflow-y-auto px-0.5 py-0.5 pr-1.5 min-[900px]:block"
          >
            {months.map((month) => (
              <div key={month} className="space-y-1">
                <p className="px-2 text-xs font-semibold tabular-nums text-ink-subtle">
                  {`${month.slice(5, 7)}/${month.slice(0, 4)}`}
                </p>
                {shown
                  .filter((s) => s.sessionDate.startsWith(month))
                  .map((s) => row(s))}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function ClassSessionsTab({
  classDetail,
  onFeedback,
  onGoToSetup,
  onGenerateSessions,
}: ClassSessionsTabProps) {
  const { t } = useTranslation();
  const { t: ts } = useTranslation("classSpace");
  const queryClient = useQueryClient();
  const now = useNow();
  const schoolConfiguration = useTimetableConfiguration();

  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(
    null,
  );
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [creatingSession, setCreatingSession] = useState(false);
  const [rebuildingSessions, setRebuildingSessions] = useState(false);
  const [cancellingSession, setCancellingSession] = useState<Session | null>(
    null,
  );
  const [sessionForm, setSessionForm] = useState<SessionScheduleForm>({
    mentorId: "",
    sessionDate: "",
    startTime: "",
    endTime: "",
    meetingLink: "",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<AcademicError>(null);

  const validSchoolSlot = Boolean(
    schoolConfiguration.data?.slots.some((slot) =>
      matchesSlot(slot, sessionForm.startTime, sessionForm.endTime),
    ),
  );

  const dayLabels = useMemo(
    () => ({
      today: ts("today"),
      tomorrow: ts("tomorrow"),
      yesterday: ts("yesterday"),
    }),
    [ts],
  );

  // Load all class sessions for instant Student-style rail navigation
  const sessionsResource = useApiResource(
    (signal) =>
      collectPagedItems((pageNumber) =>
        sessionsApi.list(
          {
            classId: classDetail.id,
            pageNumber,
            pageSize: 100,
          },
          { signal },
        ),
      ),
    [classDetail.id],
    {
      queryKey: coordinatorQueryKeys.classes.sessions(classDetail.id, [
        "all-rail",
      ]),
    },
  );

  const mentorOptions = useApiResource(
    (signal) => sessionsApi.options({ signal }),
    [],
    {
      queryKey: ["sessions", "options"],
      enabled: Boolean(editingSession) || creatingSession,
    },
  );

  const allSlots = useMemo(
    () =>
      [...(sessionsResource.data ?? [])].sort(
        (a, b) =>
          sessionInstant(a, "start") - sessionInstant(b, "start") ||
          a.id - b.id,
      ),
    [sessionsResource.data],
  );

  const activeSlots = useMemo(
    () => allSlots.filter((s) => s.status !== "Cancelled"),
    [allSlots],
  );
  const cancelledCount = allSlots.length - activeSlots.length;
  const visibleSlots = includeCancelled ? allSlots : activeSlots;

  // Smart default selection: next upcoming session (or last completed) — matches Student
  const defaultSession = useMemo(() => {
    if (!visibleSlots.length) return null;
    const nextUpcoming = visibleSlots.find(
      (s) =>
        s.status !== "Cancelled" &&
        s.status !== "Done" &&
        sessionInstant(s, "end") > now,
    );
    return nextUpcoming ?? visibleSlots[visibleSlots.length - 1];
  }, [visibleSlots, now]);

  const current =
    visibleSlots.find((s) => s.id === selectedSessionId) ??
    allSlots.find((s) => s.id === selectedSessionId) ??
    defaultSession;

  const refreshSessions = async () => {
    await invalidateAcademicOperations(queryClient);
  };

  const openEditor = (session: Session) => {
    if (session.status !== "Upcoming") return;
    setDialogError(null);
    setSessionForm({
      sessionDate: session.sessionDate,
      mentorId: String(session.mentorId),
      startTime: session.startTime.slice(0, 5),
      endTime: session.endTime.slice(0, 5),
      meetingLink: session.meetingLink || "",
      notes: session.notes || "",
    });
    setEditingSession(session);
  };

  const openCreator = () => {
    setDialogError(null);
    const firstSlot = classDetail.scheduleSlots?.[0];
    setSessionForm({
      sessionDate: classDetail.startDate || "",
      mentorId: classDetail.mentor ? String(classDetail.mentor.id) : "",
      startTime: firstSlot?.startTime.slice(0, 5) || "",
      endTime: firstSlot?.endTime.slice(0, 5) || "",
      meetingLink: "",
      notes: "",
    });
    setCreatingSession(true);
  };

  const closeSessionEditor = () => {
    setEditingSession(null);
    setCreatingSession(false);
  };

  const saveSession = async () => {
    if ((!editingSession && !creatingSession) || busy) return;
    if (
      !mentorOptions.data?.mentors.some(
        (mentor) => String(mentor.id) === sessionForm.mentorId,
      )
    ) {
      setDialogError({ key: "classSessions.mentorRequired" });
      return;
    }
    setBusy(true);
    setDialogError(null);
    try {
      if (editingSession) {
        await sessionsApi.updateSchedule(editingSession.id, {
          mentorId: Number(sessionForm.mentorId),
          sessionDate: sessionForm.sessionDate,
          startTime: sessionForm.startTime,
          endTime: sessionForm.endTime,
          meetingLink: sessionForm.meetingLink || null,
          expectedUpdatedAt: editingSession.updatedAt,
        });
        onFeedback({
          tone: "success",
          text: { key: "classSessions.rescheduled" },
        });
      } else {
        const created = await sessionsApi.create({
          classId: classDetail.id,
          mentorId: Number(sessionForm.mentorId),
          sessionDate: sessionForm.sessionDate,
          startTime: sessionForm.startTime,
          endTime: sessionForm.endTime,
          meetingLink: sessionForm.meetingLink || null,
          notes: sessionForm.notes || null,
        });
        if (created?.id) setSelectedSessionId(created.id);
        onFeedback({ tone: "success", text: { key: "classSessions.added" } });
      }
      closeSessionEditor();
      await refreshSessions();
    } catch (error) {
      setDialogError(normalizeApiError(error));
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async (reason: string) => {
    if (!cancellingSession || busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      await sessionsApi.cancel(
        cancellingSession.id,
        cancellingSession.updatedAt,
        reason,
      );
      setCancellingSession(null);
      onFeedback({ tone: "success", text: { key: "classSessions.cancelled" } });
      await refreshSessions();
    } catch (error) {
      setDialogError(normalizeApiError(error));
    } finally {
      setBusy(false);
    }
  };

  const canEditSession =
    classDetail.courseStatus === "Active" &&
    classDetail.programStatus !== "Completed" &&
    classDetail.programStatus !== "Archived" &&
    (classDetail.status === "Upcoming" || classDetail.status === "InProgress");
  const canAddSession =
    canEditSession &&
    (classDetail.status === "Upcoming" ||
      classDetail.status === "InProgress") &&
    Boolean(classDetail.startDate && classDetail.endDate);
  const canRebuildSessions = classDetail.canRebuildSessions;

  const doneCount = activeSlots.filter(
    (s) => s.status === "Done" || sessionInstant(s, "end") <= now,
  ).length;
  const totalActive = activeSlots.length || 1;
  const percent = Math.round((doneCount / totalActive) * 100);

  const currentIdx = current
    ? visibleSlots.findIndex((s) => s.id === current.id)
    : -1;
  const previous = currentIdx > 0 ? visibleSlots[currentIdx - 1] : null;
  const next =
    currentIdx >= 0 && currentIdx < visibleSlots.length - 1
      ? visibleSlots[currentIdx + 1]
      : null;

  const copyMeet = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(ts("meetLinkCopied"));
    } catch {
      // Clipboard unavailable; ignore gracefully.
    }
  };

  if (sessionsResource.loading) {
    return <SkeletonState rows={6} />;
  }

  if (sessionsResource.error) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6">
        <ErrorState
          error={sessionsResource.error}
          onRetry={sessionsResource.reload}
        />
      </div>
    );
  }

  if (allSlots.length === 0) {
    return (
      <div className="space-y-4">
        <ClassResourceBank classId={classDetail.id} onFeedback={onFeedback} />
        <div className="rounded-2xl border border-line bg-surface">
          <NoSessionsState
            classDetail={classDetail}
            onGoToSetup={onGoToSetup}
            onGenerateSessions={onGenerateSessions}
            onAddSession={openCreator}
          />
        </div>
        <Modal
          open={creatingSession}
          title={t("academic:classSessions.addTitle")}
          description={t("academic:classSessions.addIntro", {
            name: classDetail.name,
          })}
          onClose={busy ? undefined : closeSessionEditor}
          footer={
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={closeSessionEditor}
              >
                {t("academic:actions.cancel")}
              </Button>
              <Button
                disabled={
                  busy ||
                  !sessionForm.mentorId ||
                  mentorOptions.loading ||
                  Boolean(mentorOptions.error) ||
                  !sessionForm.sessionDate ||
                  !validSchoolSlot ||
                  !sessionForm.startTime ||
                  !sessionForm.endTime ||
                  sessionForm.startTime >= sessionForm.endTime
                }
                onClick={saveSession}
              >
                {busy
                  ? t("academic:classSessions.adding")
                  : t("academic:classSessions.add")}
              </Button>
            </>
          }
        >
          {dialogError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {formatAcademicMessage(dialogError)}
            </p>
          )}
          {mentorOptions.error && (
            <ErrorState
              error={mentorOptions.error}
              onRetry={mentorOptions.reload}
            />
          )}
          <SessionEditorFields
            disabled={busy}
            mentors={mentorOptions.data?.mentors || []}
            mentorLoading={mentorOptions.loading}
            form={sessionForm}
            startDate={classDetail.startDate}
            endDate={classDetail.endDate}
            showNotes
            onChange={setSessionForm}
          />
        </Modal>
      </div>
    );
  }

  const currentNumber =
    current?.classSessionNumber ??
    (current ? allSlots.findIndex((s) => s.id === current.id) + 1 : null);
  const currentNotStarted = current
    ? dayjs(`${current.sessionDate}T${current.startTime}+07:00`).isAfter(
        dayjs(),
      )
    : false;
  const currentHappeningNow = current
    ? current.status === "Upcoming" &&
      !currentNotStarted &&
      dayjs(`${current.sessionDate}T${current.endTime}+07:00`).isAfter(dayjs())
    : false;
  const currentCanEdit = Boolean(
    current &&
      canEditSession &&
      current.status === "Upcoming" &&
      currentNotStarted,
  );
  const hasMeetingLink = isMeetingLink(current?.meetingLink);
  const hasRecordingLink = isMeetingLink(current?.recordingLink);

  return (
    <div className="space-y-4">
      {/* 1:1 Student Session Workspace Split: Sticky Rail Left + Session Detail Card Right */}
      <div className="flex min-w-0 flex-col items-start gap-5 min-[900px]:flex-row">
        <CoordinatorSessionRail
          slots={allSlots}
          cancelledCount={cancelledCount}
          includeCancelled={includeCancelled}
          onToggleCancelled={() => setIncludeCancelled((v) => !v)}
          currentId={current?.id ?? null}
          now={now}
          dayLabels={dayLabels}
          doneCount={doneCount}
          totalActive={activeSlots.length}
          percent={percent}
          onSelect={(s) => setSelectedSessionId(s.id)}
        />

        {current ? (
          <div className="w-full min-w-0 flex-1 space-y-4">
            <section className="w-full min-w-0 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {/* Session Header (Prominent Number Tile + Big Title + Prev/Next + Coordinator Controls) */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5 sm:py-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-brand-200 bg-brand-50 text-center text-brand-700">
                    <div>
                      <div className="text-xl font-bold leading-5 tabular-nums">
                        {currentNumber ?? current.sessionDate.slice(8, 10)}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold leading-3 text-brand-700/80">
                        {current.sessionDate.slice(8, 10)}{" "}
                        {shortMonthLabel(current.sessionDate)}
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-lg font-bold text-ink">
                        {current.title ||
                          ts("sessionFallback", {
                            number: currentNumber ?? "",
                          })}
                      </h2>
                      <StatusBadge
                        status={
                          currentHappeningNow ? "InProgress" : current.status
                        }
                      />
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-ink-muted">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock
                          className="h-4 w-4 text-ink-subtle"
                          aria-hidden="true"
                        />
                        {compactDate(current.sessionDate, now, dayLabels)} ·{" "}
                        {current.startTime.slice(0, 5)}–
                        {current.endTime.slice(0, 5)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <User
                          className="h-4 w-4 text-ink-subtle"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-ink">
                          {current.mentorName ||
                            t("academic:classSettings.state.NotAssigned")}
                        </span>
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentCanEdit && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Pencil}
                        className="h-9 rounded-xl"
                        onClick={() => openEditor(current)}
                      >
                        {t("common:actions.edit")}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={XCircle}
                        className="h-9 rounded-xl text-ink-muted hover:border-rose-200 hover:bg-rose-500/10 hover:text-rose-700"
                        onClick={() => {
                          setDialogError(null);
                          setCancellingSession(current);
                        }}
                      >
                        {t("academic:classSessions.cancel")}
                      </Button>
                    </>
                  )}
                  {canRebuildSessions && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={RefreshCw}
                      className="h-9 rounded-xl"
                      onClick={() => {
                        setDialogError(null);
                        setRebuildingSessions(true);
                      }}
                    >
                      {t("academic:classSessions.rebuild")}
                    </Button>
                  )}
                  {canAddSession && (
                    <Button
                      size="sm"
                      icon={Plus}
                      className="h-9 rounded-xl"
                      onClick={openCreator}
                    >
                      {t("academic:classSessions.add")}
                    </Button>
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!previous}
                      onClick={() =>
                        previous && setSelectedSessionId(previous.id)
                      }
                      aria-label={ts("previousSession")}
                      className={iconButton}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={!next}
                      onClick={() => next && setSelectedSessionId(next.id)}
                      aria-label={ts("nextSession")}
                      className={iconButton}
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Dedicated Google Meet & Recording Strip (Exact Student Parity) */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-muted/45 px-4 py-3.5 sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "grid h-11 w-11 shrink-0 place-items-center rounded-xl",
                      hasMeetingLink
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-ink-muted",
                    )}
                  >
                    <Video className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {ts("googleMeetRoom")}
                      </p>
                      {hasMeetingLink && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          {ts("googleMeetReady")}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">
                      {hasMeetingLink
                        ? displayHostPath(current.meetingLink!)
                        : ts("googleMeetWaiting")}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {hasRecordingLink && (
                    <a
                      href={current.recordingLink!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-line-dark bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                    >
                      <PlayCircle
                        className="h-4 w-4 text-brand-600"
                        aria-hidden="true"
                      />
                      {ts("watchRecording")}
                    </a>
                  )}
                  {hasMeetingLink && (
                    <>
                      <button
                        type="button"
                        onClick={() => void copyMeet(current.meetingLink!)}
                        aria-label={ts("copyMeetLink")}
                        title={ts("copyMeetLink")}
                        className={iconButton}
                      >
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <a
                        href={current.meetingLink!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
                      >
                        <Video className="h-4 w-4" aria-hidden="true" />
                        {ts("joinGoogleMeet")}
                      </a>
                    </>
                  )}
                </div>
              </div>

              {/* Session Materials & Assignments */}
              <div className="p-4 sm:p-5">
                <SessionAcademicDetails
                  session={current}
                  classId={classDetail.id}
                  onFeedback={onFeedback}
                />
              </div>
            </section>

            {/* Class General Resource Bank */}
            <ClassResourceBank
              classId={classDetail.id}
              onFeedback={onFeedback}
            />
          </div>
        ) : null}
      </div>

      {/* ── Add / Reschedule modal ── */}
      <Modal
        open={Boolean(editingSession) || creatingSession}
        title={
          editingSession
            ? t("academic:classSessions.editTitle")
            : t("academic:classSessions.addTitle")
        }
        description={
          editingSession
            ? t("academic:classSessions.editIntro")
            : t("academic:classSessions.addIntro", { name: classDetail.name })
        }
        onClose={busy ? undefined : closeSessionEditor}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={closeSessionEditor}
            >
              {t("academic:actions.cancel")}
            </Button>
            <Button
              disabled={
                busy ||
                !sessionForm.mentorId ||
                mentorOptions.loading ||
                Boolean(mentorOptions.error) ||
                !sessionForm.sessionDate ||
                !validSchoolSlot ||
                !sessionForm.startTime ||
                !sessionForm.endTime ||
                sessionForm.startTime >= sessionForm.endTime
              }
              onClick={saveSession}
            >
              {busy
                ? t("academic:actions.saving")
                : editingSession
                  ? t("academic:actions.saveChanges")
                  : t("academic:classSessions.add")}
            </Button>
          </>
        }
      >
        {dialogError && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {formatAcademicMessage(dialogError)}
          </p>
        )}
        {mentorOptions.error && (
          <ErrorState
            error={mentorOptions.error}
            onRetry={mentorOptions.reload}
          />
        )}
        <SessionEditorFields
          disabled={busy}
          mentors={mentorOptions.data?.mentors || []}
          mentorLoading={mentorOptions.loading}
          form={sessionForm}
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          showNotes={creatingSession}
          onChange={setSessionForm}
        />
      </Modal>

      {rebuildingSessions && (
        <ClassScheduleDialog
          open
          mode="rebuild"
          classId={classDetail.id}
          className={classDetail.name}
          expectedClassUpdatedAt={classDetail.updatedAt}
          programStartDate={classDetail.programStartDate}
          programEndDate={classDetail.programEndDate}
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          scheduleSlots={classDetail.scheduleSlots}
          onClose={() => setRebuildingSessions(false)}
          onGenerated={() => undefined}
          onRebuilt={async (result) => {
            setRebuildingSessions(false);
            setSelectedSessionId(null);
            onFeedback({
              tone: "success",
              text: result.deletedSessionsCount
                ? {
                    key: "classSessions.rebuilt",
                    values: {
                      deleted: result.deletedSessionsCount,
                      created: result.createdSessionsCount,
                    },
                  }
                : { key: "classSessions.configUpdated" },
            });
            await refreshSessions();
          }}
        />
      )}

      {/* ── Cancel confirm ── */}
      <CancelSessionDialog
        key={cancellingSession?.id ?? "no-cancellation"}
        open={Boolean(cancellingSession)}
        busy={busy}
        error={formatAcademicMessage(dialogError)}
        onCancel={() => setCancellingSession(null)}
        onConfirm={doCancel}
      />
    </div>
  );
}
