import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  User,
  Video,
  XCircle,
} from "lucide-react";
import { Button, Field, Modal, StatusBadge, Tabs } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import ClassScheduleDialog from "@/features/coordinator/components/ClassScheduleDialog";
import CancelSessionDialog from "@/features/sessions/components/CancelSessionDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import TimetableSlotSelect from "@/features/sessions/components/TimetableSlotSelect";
import {
  matchesSlot,
  useTimetableConfiguration,
} from "@/features/sessions/api/timetableApi";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import {
  SessionAcademicDetails,
  ClassResourceBank,
} from "@/features/coordinator/components/SessionAcademicDetails";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  Session,
  SessionStatus,
  SessionOption,
} from "@/features/sessions/types";
import type { ClassDetail } from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { dayjs, formatDate, formatTimeOnly } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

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
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-muted text-ink-muted/50">
        <CalendarClock size={28} strokeWidth={1} />
      </div>
      <h3 className="mt-4 text-[15px] font-bold text-ink-dark">
        No sessions yet
      </h3>

      {!operational ? (
        <p className="mt-2 max-w-xs text-[13px] text-ink-muted">
          This class is {classDetail.status.toLowerCase()} and sessions are
          managed historically.
        </p>
      ) : classDetail.hasDeliveryStarted ? (
        <>
          <p className="mt-2 max-w-sm text-[13px] text-ink-muted">
            Delivery has started. Bulk generation is locked; manage individual
            sessions instead.
          </p>
          {hasBasicInfo && (
            <Button className="mt-4" icon={Plus} onClick={onAddSession}>
              Add session
            </Button>
          )}
        </>
      ) : allReady && classDetail.canGenerateSessions ? (
        <>
          <p className="mt-2 max-w-xs text-[13px] text-ink-muted">
            All setup is complete. Generate sessions from the weekly schedule to
            start this class.
          </p>
          <button
            type="button"
            onClick={onGenerateSessions}
            className="mt-4 flex min-h-8 items-center gap-2 rounded-xl bg-brand-700 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-brand-800 transition-colors"
          >
            <CalendarDays size={15} /> Generate sessions
          </button>
          <button
            type="button"
            onClick={onAddSession}
            className="mt-3 flex min-h-8 items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline"
          >
            <Plus size={14} /> Add one session instead
          </button>
        </>
      ) : (
        <>
          <p className="mt-2 max-w-xs text-[13px] text-ink-muted">
            Complete the class setup before generating sessions.
          </p>
          <div className="mt-4 rounded-xl border border-line bg-white px-5 py-4 text-left text-[12px] text-ink-dark shadow-sm">
            <div className="mb-2 font-semibold text-ink-muted uppercase tracking-wider text-xs">
              Still needed
            </div>
            <ul className="space-y-2">
              {!hasBasicInfo && (
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                  Set start and end dates
                </li>
              )}
              {!hasMentor && (
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                  Assign a mentor
                </li>
              )}
              {!hasSchedule && (
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                  Configure weekly schedule
                </li>
              )}
            </ul>
          </div>
          <button
            type="button"
            onClick={onGoToSetup}
            className="mt-4 flex min-h-8 items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline"
          >
            Go to Setup <ArrowRight size={14} />
          </button>
          {hasBasicInfo && hasMentor && (
            <button
              type="button"
              onClick={onAddSession}
              className="mt-3 flex min-h-8 items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline"
            >
              <Plus size={14} /> Add a single session
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ─── Session row ──────────────────────────────────────────────────────────────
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
  return (
    <fieldset
      disabled={disabled}
      className="m-0 grid min-w-0 grid-cols-1 gap-4 border-0 p-0 sm:grid-cols-2 [&_input]:min-w-0 [&_input]:text-base [&_select]:text-base [&_textarea]:text-base md:[&_input]:text-sm md:[&_select]:text-sm md:[&_textarea]:text-sm"
    >
      <legend className="sr-only">Session schedule</legend>
      <div className="sm:col-span-2">
        <Field label="Mentor for this session" required>
          <select
            value={form.mentorId}
            disabled={mentorLoading}
            onChange={(event) =>
              onChange({ ...form, mentorId: event.target.value })
            }
          >
            <option value="">
              {mentorLoading ? "Loading mentors…" : "Select an active mentor"}
            </option>
            {mentors.map((mentor) => (
              <option key={mentor.id} value={mentor.id}>
                {mentor.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="mt-1 text-xs text-ink-muted">
          Changes apply only to this session, not the class mentor or other
          sessions.
        </p>
      </div>
      <Field label="Date" required>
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
      <Field label="School time slot" required>
        <TimetableSlotSelect
          startTime={form.startTime}
          endTime={form.endTime}
          onChange={(startTime, endTime) =>
            onChange({ ...form, startTime, endTime })
          }
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Meeting URL">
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
          <Field label="Notes">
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
        <p className="sm:col-span-2 text-[12px] font-medium text-red-600">
          End time must be later than start time.
        </p>
      )}
    </fieldset>
  );
}

function SessionRow({
  session,
  classId,
  canEdit,
  isExpanded,
  isNextUp,
  onToggleExpand,
  onEdit,
  onCancel,
  onFeedback,
}: {
  session: Session;
  classId: number;
  canEdit: boolean;
  isExpanded: boolean;
  isNextUp?: boolean;
  onToggleExpand: (id: number) => void;
  onEdit: (s: Session) => void;
  onCancel: (s: Session) => void;
  onFeedback: (msg: FeedbackMessage) => void;
}) {
  const upcoming = session.status === "Upcoming";
  const notStarted = dayjs(
    `${session.sessionDate}T${session.startTime}+07:00`,
  ).isAfter(dayjs());
  const done = session.status === "Done";

  return (
    <div
      role="listitem"
      className={cn(
        "border-b border-line py-3 px-2 sm:px-3 transition-colors last:border-0 rounded-lg",
        isNextUp && "bg-brand-50/40 border-l-2 border-l-brand-600",
      )}
    >
      <div className="grid min-w-0 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 min-[1360px]:flex min-[1360px]:gap-4">
        {/* Day number avatar */}
        <div
          className={cn(
            "row-span-2 flex h-10 w-10 shrink-0 flex-col items-center justify-center self-start rounded-xl text-center min-[1360px]:self-auto",
            done
              ? "bg-emerald-50 text-emerald-700"
              : upcoming
                ? "bg-brand-50 text-brand-800"
                : "bg-surface-muted text-ink-muted",
          )}
        >
          <span className="text-[16px] font-extrabold leading-none">
            {session.sessionDate.slice(-2)}
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-wide">
            {new Date(session.sessionDate).toLocaleDateString("en", {
              month: "short",
            })}
          </span>
        </div>

        {/* Date, Title, Mentor */}
        <div className="col-start-2 row-start-1 min-w-0 min-[1360px]:w-72 min-[1360px]:shrink-0">
          <div
            className="text-[14px] font-bold text-ink-dark truncate"
            title={session.title || "Session Topic TBD"}
          >
            {session.title || "Session Topic TBD"}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
            <span>{formatDate(session.sessionDate, "ddd, DD MMM YYYY")}</span>
            <span>·</span>
            <span>
              {formatTimeOnly(session.startTime)}–
              {formatTimeOnly(session.endTime)}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 font-medium text-ink">
              <User size={11} className="text-ink-muted" />
              Instructor: {session.mentorName || "Not assigned"}
            </span>
          </div>
        </div>

        {/* A shared second line keeps laptop rows compact; wide screens retain columns. */}
        <div className="col-start-2 col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 min-[1360px]:contents">
          {/* Status & Next Up badge */}
          <div className="min-w-0 min-[1360px]:w-28 min-[1360px]:shrink-0 flex items-center gap-1.5 flex-wrap">
            <StatusBadge status={session.status} />
            {isNextUp && (
              <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-800">
                Next up
              </span>
            )}
          </div>

          {/* Meeting link */}
          <div className="min-w-0 min-[1360px]:w-28 min-[1360px]:shrink-0">
            {session.meetingLink ? (
              <a
                href={session.meetingLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold text-brand-700 hover:underline"
              >
                <Video size={13} /> Room link <ExternalLink size={11} />
              </a>
            ) : (
              <span className="text-[11px] text-slate-400 italic">
                No room link
              </span>
            )}
          </div>

          {/* Academic counts & expand button */}
          <div className="flex min-w-0 flex-wrap items-center gap-2 min-[1360px]:flex-1 min-[1360px]:justify-end">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                (session.materialsCount ?? 0) > 0
                  ? "bg-brand-50 text-brand-800 border border-brand-200/60"
                  : "bg-surface-muted text-ink-muted",
              )}
            >
              <Paperclip size={11} />
              {session.materialsCount ?? 0} materials
            </span>

            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                (session.assignmentsCount ?? 0) > 0
                  ? "bg-amber-50 text-amber-800 border border-amber-200/60"
                  : "bg-surface-muted text-ink-muted",
              )}
            >
              <ClipboardList size={11} />
              {session.assignmentsCount ?? 0} assignments
            </span>

            <button
              type="button"
              onClick={() => onToggleExpand(session.id)}
              className="inline-flex items-center gap-1 rounded-md bg-brand-50/80 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 hover:text-brand-900 transition-colors"
            >
              {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              <span>{isExpanded ? "Hide details" : "Academic details"}</span>
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="col-start-3 row-start-1 shrink-0">
          <ActionMenu
            label={`Actions for ${session.sessionDate}`}
            items={[
              {
                label: isExpanded
                  ? "Hide academic details"
                  : "View academic details",
                icon: isExpanded ? ChevronUp : ChevronDown,
                onSelect: () => onToggleExpand(session.id),
              },
              ...(upcoming && notStarted
                ? [
                    {
                      label: "Edit session / mentor",
                      icon: Pencil,
                      disabled: !canEdit,
                      onSelect: () => onEdit(session),
                    },
                    {
                      label: "Cancel session",
                      disabled: !canEdit,
                      icon: XCircle,
                      tone: "danger" as const,
                      onSelect: () => onCancel(session),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>

      {isExpanded && (
        <SessionAcademicDetails
          session={session}
          classId={classId}
          onFeedback={onFeedback}
        />
      )}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function ClassSessionsTab({
  classDetail,
  onFeedback,
  onGoToSetup,
  onGenerateSessions,
}: ClassSessionsTabProps) {
  const queryClient = useQueryClient();
  const [sessionStatus, setSessionStatus] = useState<
    SessionStatus | "remaining" | ""
  >(
    classDetail.status === "Completed" || classDetail.status === "Archived"
      ? ""
      : "remaining",
  );
  const schoolConfiguration = useTimetableConfiguration();
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(DEFAULT_PAGE_SIZE);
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
  const validSchoolSlot = Boolean(
    schoolConfiguration.data?.slots.some((slot) =>
      matchesSlot(slot, sessionForm.startTime, sessionForm.endTime),
    ),
  );
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [expandedSessionIds, setExpandedSessionIds] = useState<Set<number>>(
    new Set(),
  );
  const toggleExpand = (id: number) => {
    setExpandedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const sessions = useApiResource(
    (signal) =>
      sessionsApi.list(
        {
          classId: classDetail.id,
          status:
            sessionStatus === "remaining"
              ? "Upcoming"
              : sessionStatus || undefined,
          notEndedOnly: sessionStatus === "remaining" || undefined,
          pageNumber: sessionPage,
          pageSize: sessionPageSize,
        },
        { signal },
      ),
    [classDetail.id, sessionStatus, sessionPage, sessionPageSize],
    {
      queryKey: coordinatorQueryKeys.classes.sessions(classDetail.id, [
        sessionPage,
        sessionPageSize,
        sessionStatus,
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
      setDialogError("Select an active mentor for this session.");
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
        onFeedback({ tone: "success", text: "Session rescheduled." });
      } else {
        await sessionsApi.create({
          classId: classDetail.id,
          mentorId: Number(sessionForm.mentorId),
          sessionDate: sessionForm.sessionDate,
          startTime: sessionForm.startTime,
          endTime: sessionForm.endTime,
          meetingLink: sessionForm.meetingLink || null,
          notes: sessionForm.notes || null,
        });
        onFeedback({ tone: "success", text: "Session added." });
        setSessionStatus("remaining");
        setSessionPage(1);
      }
      closeSessionEditor();
      await refreshSessions();
    } catch (error) {
      setDialogError(normalizeApiError(error).message);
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
      onFeedback({ tone: "success", text: "Session cancelled." });
      await refreshSessions();
    } catch (error) {
      setDialogError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const sessionItems = pageItems(sessions.data);
  const hasAnySessions = classDetail.sessionsCount > 0;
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

  // ── No sessions at all — show contextual state ─────────────────────────────
  if (!hasAnySessions && !sessions.loading && !sessions.error) {
    return (
      <div className="min-w-0 space-y-4 p-4 sm:p-6">
        <ClassResourceBank classId={classDetail.id} onFeedback={onFeedback} />
        <div className="rounded-2xl border border-line bg-white shadow-sm">
          <NoSessionsState
            classDetail={classDetail}
            onGoToSetup={onGoToSetup}
            onGenerateSessions={onGenerateSessions}
            onAddSession={openCreator}
          />
        </div>
        <Modal
          open={creatingSession}
          title="Add single session"
          description={`Add an individual session for ${classDetail.name}. It will not change the weekly schedule.`}
          onClose={busy ? undefined : closeSessionEditor}
          footer={
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={closeSessionEditor}
              >
                Cancel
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
                {busy ? "Adding…" : "Add session"}
              </Button>
            </>
          }
        >
          {dialogError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {dialogError}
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

  const nextSession = classDetail.upcomingSessions[0];
  const isNextSessionInCurrentView = sessionItems.some(
    (s) => s.id === nextSession?.id,
  );

  return (
    <div className="flex min-w-0 flex-col gap-3.5 p-4 sm:p-6">
      {/* ── Mini Next Session indicator (only when next session is not in current view/tab) ── */}
      {nextSession && !isNextSessionInCurrentView && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-brand-200/80 bg-brand-50/70 px-3.5 py-2 text-xs text-brand-950">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Next session
            </span>
            <span className="font-bold">
              {formatDate(nextSession.sessionDate, "ddd, DD MMM YYYY")} ·{" "}
              {nextSession.startTime.slice(0, 5)}–
              {nextSession.endTime.slice(0, 5)}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              Instructor: {nextSession.mentorName || "Not assigned"}
            </span>
          </div>
          {nextSession.meetingLink && (
            <a
              href={nextSession.meetingLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-brand-700 hover:underline"
            >
              <Video size={12} /> Room link <ExternalLink size={10} />
            </a>
          )}
        </div>
      )}

      {/* ── Class general resource bank (Compact) ── */}
      <ClassResourceBank classId={classDetail.id} onFeedback={onFeedback} />

      {/* ── Sessions table ── */}
      <div className="min-w-0 rounded-2xl border border-line bg-white shadow-sm overflow-hidden">
        {/* Table header */}
        <div className="flex flex-col items-start gap-3 border-b border-line px-4 py-3.5 sm:px-5 min-[1400px]:flex-row min-[1400px]:items-center min-[1400px]:justify-between">
          <h3 className="text-[14px] font-bold text-brand-950">Sessions</h3>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted">
              <span className="whitespace-nowrap">
                {classDetail.completedSessionsCount} completed
              </span>
              <span className="whitespace-nowrap">
                {classDetail.cancelledSessionsCount} cancelled
              </span>
            </div>
            {canRebuildSessions && (
              <Button
                variant="secondary"
                icon={RefreshCw}
                onClick={() => {
                  setDialogError(null);
                  setRebuildingSessions(true);
                }}
              >
                Rebuild sessions
              </Button>
            )}
            {canAddSession && (
              <Button icon={Plus} onClick={openCreator}>
                Add session
              </Button>
            )}
          </div>
        </div>

        {/* Filter tabs */}
        <div className="min-w-0 border-b border-line px-4 pt-2 [&_[role=tab]]:whitespace-nowrap">
          <Tabs
            label="Filter sessions by status"
            items={[
              { key: "remaining", label: "Current & upcoming" },
              { key: "all", label: `All (${classDetail.sessionsCount})` },
              {
                key: "Done",
                label: `Completed (${classDetail.completedSessionsCount})`,
              },
              {
                key: "Cancelled",
                label: `Cancelled (${classDetail.cancelledSessionsCount})`,
              },
            ]}
            active={sessionStatus || "all"}
            onChange={(next) => {
              setSessionStatus(
                next === "all" ? "" : (next as SessionStatus | "remaining"),
              );
              setSessionPage(1);
              setExpandedSessionIds(new Set());
            }}
          />
        </div>

        {/* Session list */}
        <div className="px-5">
          {sessions.loading ? (
            <div className="space-y-3 py-4">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-xl bg-surface-muted"
                />
              ))}
            </div>
          ) : sessions.error ? (
            <ErrorState error={sessions.error} onRetry={sessions.reload} />
          ) : sessionItems.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-ink-muted">
              <p>
                {sessionStatus === "remaining"
                  ? "No current or upcoming sessions."
                  : "No sessions match this filter."}
              </p>
              {sessionStatus === "remaining" && (
                <button
                  type="button"
                  className="mt-2 font-semibold text-brand-700 hover:underline"
                  onClick={() => {
                    setSessionStatus("");
                    setSessionPage(1);
                  }}
                >
                  View all sessions and history →
                </button>
              )}
            </div>
          ) : (
            <div role="list">
              {sessionItems.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  classId={classDetail.id}
                  canEdit={canEditSession}
                  isExpanded={expandedSessionIds.has(session.id)}
                  isNextUp={session.id === nextSession?.id}
                  onToggleExpand={toggleExpand}
                  onEdit={openEditor}
                  onCancel={(session) => {
                    setDialogError(null);
                    setCancellingSession(session);
                  }}
                  onFeedback={onFeedback}
                />
              ))}
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="border-t border-line px-5 py-3">
          <Pagination
            page={sessionPage}
            totalPages={pageCount(sessions.data)}
            totalCount={sessions.data?.totalCount}
            pageSize={sessionPageSize}
            disabled={
              sessions.loading || sessions.refreshing || !!sessions.error
            }
            onChange={setSessionPage}
            onPageSizeChange={(size) => {
              setSessionPageSize(size);
              setSessionPage(1);
            }}
          />
        </div>
      </div>

      {/* ── Reschedule modal ── */}
      <Modal
        open={Boolean(editingSession) || creatingSession}
        title={editingSession ? "Edit upcoming session" : "Add single session"}
        description={
          editingSession
            ? "Update the mentor, date, and time for this upcoming session only."
            : `Add an individual session for ${classDetail.name}. It will not change the weekly schedule.`
        }
        onClose={busy ? undefined : closeSessionEditor}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={closeSessionEditor}
            >
              Cancel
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
                ? "Saving…"
                : editingSession
                  ? "Save changes"
                  : "Add session"}
            </Button>
          </>
        }
      >
        {dialogError && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {dialogError}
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
            setExpandedSessionIds(new Set());
            setSessionPage(1);
            setSessionStatus("remaining");
            onFeedback({
              tone: "success",
              text: result.deletedSessionsCount
                ? `${result.deletedSessionsCount} unused sessions replaced with ${result.createdSessionsCount} new sessions. Cancelled history was kept.`
                : "Timetable configuration updated. Existing session IDs were preserved.",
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
        error={dialogError}
        onCancel={() => setCancellingSession(null)}
        onConfirm={doCancel}
      />
    </div>
  );
}
