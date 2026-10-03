import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Video,
  XCircle,
} from "lucide-react";
import { Button, Field, Modal, StatusBadge, Tabs } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { classesApi } from "@/features/coordinator/api/classesApi";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Session, SessionStatus } from "@/features/sessions/types";
import type { ClassDetail } from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

interface SessionScheduleForm {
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
    classDetail.status === "Upcoming" || classDetail.status === "InProgress";

  const allReady = hasMentor && hasSchedule && hasBasicInfo;

  return (
    <div className="flex flex-col items-center justify-center py-14 text-center">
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
      ) : allReady ? (
        <>
          <p className="mt-2 max-w-xs text-[13px] text-ink-muted">
            All setup is complete. Generate sessions from the weekly schedule to
            start this class.
          </p>
          <button
            type="button"
            onClick={onGenerateSessions}
            className="mt-4 flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-brand-700 transition-colors"
          >
            <CalendarDays size={15} /> Generate sessions
          </button>
          <button
            type="button"
            onClick={onAddSession}
            className="mt-3 flex items-center gap-1.5 text-[13px] font-semibold text-brand-600 hover:underline"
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
            <div className="mb-2 font-semibold text-ink-subtle uppercase tracking-wider text-[10px]">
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
            className="mt-4 flex items-center gap-1.5 text-[13px] font-semibold text-brand-600 hover:underline"
          >
            Go to Setup <ArrowRight size={14} />
          </button>
          {hasBasicInfo && hasMentor && (
            <button
              type="button"
              onClick={onAddSession}
              className="mt-3 flex items-center gap-1.5 text-[13px] font-semibold text-brand-600 hover:underline"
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
  onChange,
}: {
  form: SessionScheduleForm;
  startDate?: string | null;
  endDate?: string | null;
  showNotes?: boolean;
  onChange: (next: SessionScheduleForm) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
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
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start" required>
          <input
            type="time"
            value={form.startTime}
            onChange={(event) =>
              onChange({ ...form, startTime: event.target.value })
            }
          />
        </Field>
        <Field label="End" required>
          <input
            type="time"
            value={form.endTime}
            onChange={(event) =>
              onChange({ ...form, endTime: event.target.value })
            }
          />
        </Field>
      </div>
      <div className="col-span-2">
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
        <div className="col-span-2">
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
        <p className="col-span-2 text-[12px] font-medium text-red-600">
          End time must be later than start time.
        </p>
      )}
    </div>
  );
}

function SessionRow({
  session,
  onEdit,
  onCancel,
}: {
  session: Session;
  onEdit: (s: Session) => void;
  onCancel: (s: Session) => void;
}) {
  const upcoming = session.status === "Upcoming";
  const done = session.status === "Done";

  return (
    <div
      role="listitem"
      className={cn(
        "group flex items-center gap-4 border-b border-line py-3.5 last:border-0",
        session.status === "Cancelled" && "opacity-55",
      )}
    >
      {/* Day number avatar */}
      <div
        className={cn(
          "flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-center",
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

      {/* Date + time */}
      <div className="w-44 shrink-0">
        <div className="text-[13px] font-semibold text-ink-dark">
          {formatDate(session.sessionDate, "ddd, DD MMM YYYY")}
        </div>
        <div className="mt-0.5 text-[11px] text-ink-muted">
          {formatTimeOnly(session.startTime)}–{formatTimeOnly(session.endTime)}
        </div>
      </div>

      {/* Status */}
      <div className="w-24 shrink-0">
        <StatusBadge status={session.status} />
      </div>

      {/* Meeting link */}
      <div className="flex-1 min-w-0">
        {session.meetingLink ? (
          <a
            href={session.meetingLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-700 hover:underline"
          >
            <Video size={13} /> Online room <ExternalLink size={11} />
          </a>
        ) : (
          <span className="text-[12px] text-ink-muted/60">—</span>
        )}
      </div>

      {/* Actions */}
      <div className="shrink-0">
        {upcoming ? (
          <ActionMenu
            label={`Actions for ${session.sessionDate}`}
            items={[
              {
                label: "Reschedule session",
                icon: Pencil,
                onSelect: () => onEdit(session),
              },
              {
                label: "Cancel session",
                icon: XCircle,
                tone: "danger",
                onSelect: () => onCancel(session),
              },
            ]}
          />
        ) : (
          <span className="text-[11px] text-ink-subtle">History only</span>
        )}
      </div>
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
  const [sessionStatus, setSessionStatus] = useState<SessionStatus | "">("");
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [creatingSession, setCreatingSession] = useState(false);
  const [rebuildingSessions, setRebuildingSessions] = useState(false);
  const [rebuildMeetingLink, setRebuildMeetingLink] = useState("");
  const [rebuildNotes, setRebuildNotes] = useState("");
  const [cancellingSession, setCancellingSession] = useState<Session | null>(
    null,
  );
  const [sessionForm, setSessionForm] = useState<SessionScheduleForm>({
    sessionDate: "",
    startTime: "",
    endTime: "",
    meetingLink: "",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const sessions = useApiResource(
    (signal) =>
      sessionsApi.list(
        {
          classId: classDetail.id,
          status: sessionStatus || undefined,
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

  const refreshSessions = async () => {
    await invalidateAcademicOperations(queryClient);
  };

  const openEditor = (session: Session) => {
    if (session.status !== "Upcoming") return;
    setDialogError(null);
    setSessionForm({
      sessionDate: session.sessionDate,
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
    if (!classDetail.mentor) {
      setDialogError("Assign a mentor before adding a session.");
      return;
    }
    setBusy(true);
    setDialogError(null);
    try {
      if (editingSession) {
        await sessionsApi.updateSchedule(editingSession.id, {
          mentorId: editingSession.mentorId,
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
          mentorId: classDetail.mentor.id,
          sessionDate: sessionForm.sessionDate,
          startTime: sessionForm.startTime,
          endTime: sessionForm.endTime,
          meetingLink: sessionForm.meetingLink || null,
          notes: sessionForm.notes || null,
        });
        onFeedback({ tone: "success", text: "Session added." });
      }
      closeSessionEditor();
      await refreshSessions();
    } catch (error) {
      setDialogError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const rebuildSchedule = async () => {
    if (busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      const result = await classesApi.rebuildSessions(classDetail.id, {
        expectedClassUpdatedAt: classDetail.updatedAt,
        meetingLink: rebuildMeetingLink || null,
        notes: rebuildNotes || null,
      });
      setRebuildingSessions(false);
      setRebuildMeetingLink("");
      setRebuildNotes("");
      setSessionPage(1);
      setSessionStatus("");
      onFeedback({
        tone: "success",
        text: `${result.cancelledSessionsCount} upcoming sessions cancelled and ${result.createdSessionsCount} replacement sessions created.`,
      });
      await refreshSessions();
    } catch (error) {
      setDialogError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async () => {
    if (!cancellingSession || busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      await sessionsApi.cancel(
        cancellingSession.id,
        cancellingSession.updatedAt,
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
  const canAddSession =
    (classDetail.status === "Upcoming" ||
      classDetail.status === "InProgress") &&
    Boolean(classDetail.mentor && classDetail.startDate && classDetail.endDate);
  const canRebuildSessions =
    classDetail.status === "Upcoming" &&
    classDetail.completedSessionsCount === 0 &&
    Boolean(
      classDetail.mentor &&
        classDetail.startDate &&
        classDetail.endDate &&
        classDetail.scheduleSlots?.length,
    );

  // ── No sessions at all — show contextual state ─────────────────────────────
  if (!hasAnySessions && !sessions.loading && !sessions.error) {
    return (
      <div className="p-6">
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
                  !sessionForm.sessionDate ||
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
          <SessionEditorFields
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

  return (
    <div className="flex flex-col gap-4 p-6">
      {/* ── Next session banner ── */}
      {classDetail.upcomingSessions[0] &&
        (!sessionStatus || sessionStatus === "Upcoming") && (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-brand-100 bg-brand-50 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <CalendarCheck size={18} className="shrink-0 text-brand-600" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-brand-600">
                  Next session
                </div>
                <div className="mt-0.5 text-[14px] font-bold text-brand-950">
                  {formatDate(
                    classDetail.upcomingSessions[0].sessionDate,
                    "ddd, DD MMM YYYY",
                  )}{" "}
                  · {classDetail.upcomingSessions[0].startTime.slice(0, 5)}–
                  {classDetail.upcomingSessions[0].endTime.slice(0, 5)}
                </div>
              </div>
            </div>
            <StatusBadge status="Upcoming" />
          </div>
        )}

      {/* ── Sessions table ── */}
      <div className="rounded-2xl border border-line bg-white shadow-sm overflow-hidden">
        {/* Table header */}
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
          <h3 className="text-[14px] font-bold text-brand-950">Sessions</h3>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-[12px] text-ink-muted">
              <span>{classDetail.completedSessionsCount} completed</span>
              <span>·</span>
              <span>{classDetail.upcomingSessionsCount} upcoming</span>
              <span>·</span>
              <span>{classDetail.cancelledSessionsCount} cancelled</span>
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
        <div className="border-b border-line px-4 pt-2">
          <Tabs
            label="Filter sessions by status"
            items={[
              { key: "all", label: `All (${classDetail.sessionsCount})` },
              {
                key: "Upcoming",
                label: `Upcoming (${classDetail.upcomingSessionsCount})`,
              },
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
              setSessionStatus(next === "all" ? "" : (next as SessionStatus));
              setSessionPage(1);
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
              No sessions match this filter.
            </div>
          ) : (
            <div role="list">
              {sessionItems.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  onEdit={openEditor}
                  onCancel={(session) => {
                    setDialogError(null);
                    setCancellingSession(session);
                  }}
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
            disabled={sessions.refreshing}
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
        title={editingSession ? "Reschedule session" : "Add single session"}
        description={
          editingSession
            ? "Update the date and time for this upcoming session."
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
                !sessionForm.sessionDate ||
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
        <SessionEditorFields
          form={sessionForm}
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          showNotes={creatingSession}
          onChange={setSessionForm}
        />
      </Modal>

      <Modal
        open={rebuildingSessions}
        title="Rebuild upcoming sessions"
        description="Create a fresh session set from the saved delivery period and weekly schedule."
        onClose={busy ? undefined : () => setRebuildingSessions(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setRebuildingSessions(false)}
            >
              Keep current sessions
            </Button>
            <Button disabled={busy} onClick={rebuildSchedule}>
              {busy ? "Rebuilding…" : "Rebuild sessions"}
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
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">
            {classDetail.upcomingSessionsCount} upcoming session(s) will be
            marked Cancelled. Completed and already-cancelled sessions stay in
            history. No session is permanently deleted.
          </div>
          <Field label="Meeting URL for new sessions">
            <input
              type="url"
              value={rebuildMeetingLink}
              placeholder="https://meet.google.com/..."
              onChange={(event) => setRebuildMeetingLink(event.target.value)}
            />
          </Field>
          <Field label="Notes for new sessions">
            <textarea
              rows={3}
              value={rebuildNotes}
              onChange={(event) => setRebuildNotes(event.target.value)}
            />
          </Field>
        </div>
      </Modal>

      {/* ── Cancel confirm ── */}
      <ConfirmDialog
        open={Boolean(cancellingSession)}
        title="Cancel session?"
        description="The session will remain in class history with a cancelled status."
        confirmLabel="Cancel session"
        busy={busy}
        error={dialogError}
        onCancel={() => setCancellingSession(null)}
        onConfirm={doCancel}
      />
    </div>
  );
}
