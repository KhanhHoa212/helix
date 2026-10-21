import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CalendarPlus,
  Mail,
  Pencil,
  Phone,
  UserRound,
} from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Field,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Tabs,
  Toast,
} from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import CancelSessionDialog from "@/features/sessions/components/CancelSessionDialog";
import Pagination from "@/components/common/Pagination";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import { WorkspaceBackLink } from "@/features/coordinator/components/AcademicNavigation";
import AcademicContextSwitcher from "@/features/coordinator/components/AcademicContextSwitcher";
import ClassReadinessPanel from "@/features/coordinator/components/ClassReadinessPanel";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import ClassScheduleDialog from "@/features/coordinator/components/ClassScheduleDialog";
import ClassSessionDirectory from "@/features/coordinator/components/ClassSessionDirectory";
import {
  ClassDetailSkeleton,
  ClassSessionListSkeleton,
} from "@/features/coordinator/components/ClassWorkspaceSkeletons";
import UpcomingSessions from "@/features/coordinator/components/UpcomingSessions";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import {
  EnrollmentMeter,
  MentorIdentity,
  ScheduleSummary,
} from "@/features/coordinator/components/ClassDirectoryCells";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session, SessionStatus } from "@/features/sessions/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import type { FeedbackMessage } from "@/shared/types/api";
import { formatDate } from "@/shared/utils/date";

type ClassWorkspaceView = "overview" | "sessions" | "schedule" | "mentor";

interface SessionScheduleForm {
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink: string;
}

function getView(pathname: string): ClassWorkspaceView {
  if (pathname.endsWith("/sessions")) return "sessions";
  if (pathname.endsWith("/schedule")) return "schedule";
  if (pathname.endsWith("/mentor")) return "mentor";
  return "overview";
}

export default function ClassDetailPage() {
  const queryClient = useQueryClient();
  const { classId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const id = Number(classId);
  const view = getView(location.pathname);
  const [mentorDialogOpen, setMentorDialogOpen] = useState(false);
  const [editingClass, setEditingClass] = useState(false);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [removingMentor, setRemovingMentor] = useState(false);
  const [mentorId, setMentorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus | "">("");
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [cancellingSession, setCancellingSession] = useState<Session | null>(
    null,
  );
  const [sessionForm, setSessionForm] = useState<SessionScheduleForm>({
    sessionDate: "",
    startTime: "",
    endTime: "",
    meetingLink: "",
  });
  const resource = useApiResource(
    (signal) => classesApi.get(id, { signal }),
    [id],
    { queryKey: coordinatorQueryKeys.classes.detail(id) },
  );
  const mentors = useApiResource(
    (signal) => classesApi.availableMentors({}, { signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.classes.mentors(),
      enabled: view === "mentor" || mentorDialogOpen,
    },
  );
  const sessions = useApiResource(
    (signal) =>
      sessionsApi.list(
        {
          classId: id,
          status: sessionStatus || undefined,
          pageNumber: sessionPage,
          pageSize: sessionPageSize,
        },
        { signal },
      ),
    [id, sessionStatus, sessionPage, sessionPageSize],
    {
      queryKey: coordinatorQueryKeys.classes.sessions(id, [
        sessionPage,
        sessionPageSize,
        sessionStatus,
      ]),
      enabled: view === "sessions" && Number.isInteger(id) && id > 0,
    },
  );
  const classContext = useApiResource(
    (signal) =>
      classesApi.list(
        {
          courseId: resource.data?.courseId,
          pageNumber: 1,
          pageSize: 100,
        },
        { signal },
      ),
    [resource.data?.courseId],
    {
      queryKey: coordinatorQueryKeys.classes.list([
        "context-options",
        resource.data?.courseId || 0,
      ]),
      enabled: Boolean(resource.data?.courseId),
    },
  );

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid class identifier." }} />;
  }
  if (resource.loading) return <ClassDetailSkeleton />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const classDetail = resource.data;
  if (!classDetail)
    return <ErrorState error={{ message: "Class not found." }} />;

  const archived = classDetail.status === "Archived";
  const canRemoveMentor =
    classDetail.status === "Upcoming" &&
    classDetail.nonCancelledSessionsCount === 0;
  const mentorRemovalReason =
    classDetail.status === "InProgress"
      ? "Use reassign while the class is in progress."
      : classDetail.status === "Completed"
        ? "The mentor is retained for completed class history."
        : archived
          ? "Archived classes cannot be changed."
          : classDetail.nonCancelledSessionsCount > 0
            ? "Reassign the mentor because this class already has active session history."
            : "";
  const timetableParams = new URLSearchParams({
    classId: String(classDetail.id),
    className: classDetail.name,
    courseId: String(classDetail.courseId),
    courseName: classDetail.courseName,
    programId: String(classDetail.programId),
    programName: classDetail.programName,
    returnTo: coordinatorRoutes.classSessions(classDetail.id),
  });
  const contextualTimetableUrl = `${coordinatorRoutes.sessions}?${timetableParams.toString()}`;
  const openMentorDialog = () => {
    setMentorId(classDetail.mentor ? String(classDetail.mentor.id) : "");
    setMentorDialogOpen(true);
  };
  const saveMentor = async () => {
    if (!mentorId || busy) return;
    setBusy(true);
    try {
      await classesApi.assignMentor(classDetail.id, Number(mentorId));
      setMentorDialogOpen(false);
      setFeedback({ tone: "success", text: "Mentor assignment updated." });
      await queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.classes.all,
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const removeMentor = async () => {
    if (!classDetail.mentor || busy) return;
    setBusy(true);
    try {
      await classesApi.removeMentor(classDetail.id);
      setRemovingMentor(false);
      setFeedback({ tone: "success", text: "Mentor removed from the class." });
      await queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.classes.all,
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const handleSessionsGenerated = async (sessionsCount: number) => {
    setScheduleDialogOpen(false);
    setFeedback({
      tone: "success",
      text: `${sessionsCount} session${sessionsCount === 1 ? "" : "s"} generated from the recurring class schedule.`,
    });
    await queryClient.invalidateQueries({
      queryKey: coordinatorQueryKeys.classes.all,
    });
  };
  const openSessionEditor = (session: Session) => {
    if (session.status !== "Upcoming") return;
    setSessionForm({
      sessionDate: session.sessionDate,
      startTime: session.startTime.slice(0, 5),
      endTime: session.endTime.slice(0, 5),
      meetingLink: session.meetingLink || "",
    });
    setEditingSession(session);
  };
  const refreshSessionWorkspace = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.classes.detail(classDetail.id),
      }),
      queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.classes.sessions(classDetail.id, []),
        exact: false,
      }),
    ]);
  };
  const saveSessionSchedule = async () => {
    if (!editingSession || busy) return;
    setBusy(true);
    try {
      await sessionsApi.updateSchedule(editingSession.id, {
        mentorId: editingSession.mentorId,
        sessionDate: sessionForm.sessionDate,
        startTime: sessionForm.startTime,
        endTime: sessionForm.endTime,
        meetingLink: sessionForm.meetingLink || null,
        expectedUpdatedAt: editingSession.updatedAt,
      });
      setEditingSession(null);
      setFeedback({ tone: "success", text: "Session schedule updated." });
      await refreshSessionWorkspace();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const cancelSession = async (reason: string) => {
    if (!cancellingSession || busy) return;
    setBusy(true);
    try {
      await sessionsApi.cancel(
        cancellingSession.id,
        cancellingSession.updatedAt,
        reason,
      );
      setCancellingSession(null);
      setFeedback({ tone: "success", text: "Session cancelled." });
      await refreshSessionWorkspace();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <WorkspaceBackLink />
      <PageHeader
        eyebrow="COORDINATOR · CLASS"
        title={classDetail.name}
        description={`${classDetail.courseName} · ${classDetail.programName}`}
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Programs", to: coordinatorRoutes.programs },
              {
                label: classDetail.programName,
                to: coordinatorRoutes.program(classDetail.programId),
              },
              {
                label: classDetail.courseName,
                to: coordinatorRoutes.course(classDetail.courseId),
              },
              { label: classDetail.name },
            ]}
          />
        }
        badge={<StatusBadge status={classDetail.status} />}
        meta={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-ink-muted">
            <span>
              <strong className="text-ink">
                {classDetail.activeEnrollmentsCount}/{classDetail.capacity}
              </strong>{" "}
              enrolled
            </span>
            <span>
              <strong className="text-ink">{classDetail.sessionsCount}</strong>{" "}
              sessions
            </span>
            <span>
              {classDetail.startDate
                ? formatDate(classDetail.startDate, "DD MMM YYYY")
                : "Start not set"}
              {classDetail.endDate
                ? ` – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                : ""}
            </span>
            <AcademicContextSwitcher
              ancestors={[]}
              label="class"
              currentLabel={classDetail.name}
              value={classDetail.id}
              options={pageItems(classContext.data).map((item) => ({
                id: item.id,
                label: item.name,
              }))}
              loading={classContext.loading}
              variant="compact"
              onChange={(nextClassId) =>
                navigate(
                  view === "sessions"
                    ? coordinatorRoutes.classSessions(nextClassId)
                    : view === "schedule"
                      ? coordinatorRoutes.classSchedule(nextClassId)
                      : view === "mentor"
                        ? coordinatorRoutes.classMentor(nextClassId)
                        : coordinatorRoutes.class(nextClassId),
                  { state: location.state },
                )
              }
            />
          </div>
        }
        actions={
          !archived ? (
            <Button icon={Pencil} onClick={() => setEditingClass(true)}>
              Edit class
            </Button>
          ) : undefined
        }
      />
      <WorkspaceTabs
        label="Class workspace"
        showLabel={false}
        items={[
          {
            label: "Overview",
            to: coordinatorRoutes.class(classDetail.id),
            end: true,
          },
          {
            label: (
              <span className="inline-flex items-center gap-2">
                Sessions
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] text-brand-800">
                  {classDetail.sessionsCount}
                </span>
              </span>
            ),
            to: coordinatorRoutes.classSessions(classDetail.id),
          },
          {
            label: "Schedule",
            to: coordinatorRoutes.classSchedule(classDetail.id),
          },
          {
            label: "Mentor",
            to: coordinatorRoutes.classMentor(classDetail.id),
          },
        ]}
      />

      {view === "overview" ? (
        <div>
          <Section
            title="Delivery readiness"
            description="The setup required before this class can run its scheduled learning sessions."
          >
            <ClassReadinessPanel
              classDetail={classDetail}
              onAssignMentor={openMentorDialog}
              onConfigureSchedule={() =>
                navigate(coordinatorRoutes.classSchedule(classDetail.id))
              }
              onGenerateSessions={() => setScheduleDialogOpen(true)}
            />
          </Section>

          <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)] gap-6 max-lg:grid-cols-1">
            <Section
              title="Upcoming sessions"
              description="The next scheduled learning activities for this class."
              actions={
                classDetail.sessionsCount ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      navigate(coordinatorRoutes.classSessions(classDetail.id))
                    }
                  >
                    View all
                  </Button>
                ) : undefined
              }
            >
              <UpcomingSessions sessions={classDetail.upcomingSessions} />
            </Section>

            <Section title="Class information">
              <dl className="m-0 grid gap-4 text-sm">
                <div className="grid gap-2 border-b border-line pb-4">
                  <dt className="text-xs font-semibold text-ink-subtle">
                    Active enrollment
                  </dt>
                  <dd className="m-0">
                    <EnrollmentMeter
                      enrolled={classDetail.activeEnrollmentsCount}
                      capacity={classDetail.capacity}
                    />
                  </dd>
                </div>
                <div className="grid gap-2 border-b border-line pb-4">
                  <dt className="text-xs font-semibold text-ink-subtle">
                    Mentor
                  </dt>
                  <dd className="m-0">
                    <MentorIdentity name={classDetail.mentor?.fullName} />
                  </dd>
                </div>
                <div className="grid gap-2 border-b border-line pb-4">
                  <dt className="text-xs font-semibold text-ink-subtle">
                    Weekly schedule
                  </dt>
                  <dd className="m-0">
                    <ScheduleSummary
                      pattern={classDetail.schedulePattern}
                      slots={classDetail.scheduleSlots}
                    />
                  </dd>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <dt className="text-xs font-semibold text-ink-subtle">
                      Delivery period
                    </dt>
                    <dd className="mb-0 mt-1 font-semibold text-ink">
                      {classDetail.startDate
                        ? formatDate(classDetail.startDate, "DD MMM YYYY")
                        : "Not set"}
                      {classDetail.endDate
                        ? ` – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                        : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-ink-subtle">
                      Session progress
                    </dt>
                    <dd className="mb-0 mt-1 font-semibold text-ink">
                      {classDetail.completedSessionsCount} completed ·{" "}
                      {classDetail.upcomingSessionsCount} upcoming
                      {classDetail.cancelledSessionsCount
                        ? ` · ${classDetail.cancelledSessionsCount} cancelled`
                        : ""}
                    </dd>
                  </div>
                </div>
              </dl>
            </Section>
          </div>
        </div>
      ) : null}

      {view === "sessions" ? (
        <Section
          title={`Sessions in ${classDetail.name}`}
          description="Review upcoming delivery, completed sessions, and cancellations in one place."
          actions={
            <Button
              variant="secondary"
              icon={CalendarClock}
              onClick={() => navigate(contextualTimetableUrl)}
            >
              Open weekly timetable
            </Button>
          }
        >
          {sessions.loading ? (
            <ClassSessionListSkeleton />
          ) : sessions.error ? (
            <ErrorState error={sessions.error} onRetry={sessions.reload} />
          ) : (
            <>
              {classDetail.upcomingSessions[0] &&
              (!sessionStatus || sessionStatus === "Upcoming") ? (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-md bg-brand-50 px-4 py-3">
                  <div>
                    <div className="text-xs font-semibold text-brand-700">
                      Next session
                    </div>
                    <strong className="mt-1 block text-sm text-ink">
                      {formatDate(
                        classDetail.upcomingSessions[0].sessionDate,
                        "ddd, DD MMM YYYY",
                      )}{" "}
                      · {classDetail.upcomingSessions[0].startTime.slice(0, 5)}–
                      {classDetail.upcomingSessions[0].endTime.slice(0, 5)}
                    </strong>
                  </div>
                  <StatusBadge status="Upcoming" />
                </div>
              ) : null}
              <Tabs
                label="Filter sessions by status"
                items={[
                  { key: "all", label: `All ${classDetail.sessionsCount}` },
                  {
                    key: "Upcoming",
                    label: `Upcoming ${classDetail.upcomingSessionsCount}`,
                  },
                  {
                    key: "Done",
                    label: `Completed ${classDetail.completedSessionsCount}`,
                  },
                  {
                    key: "Cancelled",
                    label: `Cancelled ${classDetail.cancelledSessionsCount}`,
                  },
                ]}
                active={sessionStatus || "all"}
                onChange={(next) => {
                  setSessionStatus(
                    next === "all" ? "" : (next as SessionStatus),
                  );
                  setSessionPage(1);
                }}
              />
              <ClassSessionDirectory
                sessions={pageItems(sessions.data)}
                onEdit={openSessionEditor}
                onCancel={setCancellingSession}
              />
              <Pagination
                page={sessionPage}
                totalPages={pageCount(sessions.data)}
                totalCount={sessions.data?.totalCount}
                pageSize={sessionPageSize}
                disabled={sessions.refreshing}
                onChange={setSessionPage}
                onPageSizeChange={(nextPageSize) => {
                  setSessionPageSize(nextPageSize);
                  setSessionPage(1);
                }}
              />
            </>
          )}
        </Section>
      ) : null}

      {view === "schedule" ? (
        <Section
          title={`Schedule for ${classDetail.name}`}
          description="The weekly pattern used when generating concrete sessions."
          actions={
            classDetail.status === "Upcoming" ||
            classDetail.status === "InProgress" ? (
              <Button
                icon={CalendarPlus}
                onClick={() => setScheduleDialogOpen(true)}
              >
                Generate sessions
              </Button>
            ) : undefined
          }
        >
          <ScheduleSummary
            pattern={classDetail.schedulePattern}
            slots={classDetail.scheduleSlots}
          />
          <div className="mt-5 border-t border-line pt-5 text-sm text-ink-muted">
            Delivery period:{" "}
            <strong className="text-ink">
              {classDetail.startDate || "Not set"}
            </strong>{" "}
            to{" "}
            <strong className="text-ink">
              {classDetail.endDate || "Not set"}
            </strong>
          </div>
        </Section>
      ) : null}

      {view === "mentor" ? (
        <Section
          title={`Mentor for ${classDetail.name}`}
          description="The assigned mentor is synchronized to upcoming sessions by the backend."
          actions={
            !archived && classDetail.mentor ? (
              <Button icon={UserRound} onClick={openMentorDialog}>
                Reassign mentor
              </Button>
            ) : undefined
          }
        >
          {classDetail.mentor ? (
            <div className="grid gap-5 rounded-md bg-surface-muted p-5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center">
              {classDetail.mentor.avatarUrl ? (
                <img
                  className="h-14 w-14 rounded-full object-cover"
                  src={classDetail.mentor.avatarUrl}
                  alt=""
                />
              ) : (
                <span className="grid h-14 w-14 place-items-center rounded-full bg-[#e3f3ee] text-sm font-extrabold text-[#176b5b]">
                  {classDetail.mentor.fullName
                    .trim()
                    .split(/\s+/)
                    .slice(-2)
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <h3 className="m-0 text-base font-extrabold text-ink">
                  {classDetail.mentor.fullName}
                </h3>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-muted">
                  <a
                    className="inline-flex items-center gap-1.5 hover:text-brand-700 hover:underline"
                    href={`mailto:${classDetail.mentor.email}`}
                  >
                    <Mail size={14} aria-hidden="true" />
                    {classDetail.mentor.email}
                  </a>
                  {classDetail.mentor.phone ? (
                    <a
                      className="inline-flex items-center gap-1.5 hover:text-brand-700 hover:underline"
                      href={`tel:${classDetail.mentor.phone}`}
                    >
                      <Phone size={14} aria-hidden="true" />
                      {classDetail.mentor.phone}
                    </a>
                  ) : null}
                </div>
              </div>
              {!archived ? (
                <div className="grid justify-items-start gap-1.5 md:justify-items-end">
                  <Button
                    variant="ghost"
                    disabled={busy || !canRemoveMentor}
                    onClick={() => setRemovingMentor(true)}
                  >
                    Remove mentor
                  </Button>
                  {!canRemoveMentor && mentorRemovalReason ? (
                    <span className="max-w-64 text-left text-xs leading-relaxed text-ink-subtle md:text-right">
                      {mentorRemovalReason}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="grid min-h-48 place-items-center rounded-md bg-surface-muted p-8 text-center">
              <div>
                <UserRound
                  className="mx-auto text-brand-600"
                  size={28}
                  aria-hidden="true"
                />
                <h3 className="mb-1 mt-3 text-base text-ink">
                  No mentor assigned
                </h3>
                <p className="mb-4 mt-0 text-sm text-ink-muted">
                  Assign a mentor before generating this class&apos;s sessions.
                </p>
                {!archived ? (
                  <Button icon={UserRound} onClick={openMentorDialog}>
                    Assign mentor
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </Section>
      ) : null}

      <Modal
        open={Boolean(editingSession)}
        title="Reschedule session"
        description="Update this upcoming session without leaving the class workspace."
        onClose={busy ? undefined : () => setEditingSession(null)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setEditingSession(null)}
            >
              Close
            </Button>
            <Button
              disabled={
                busy ||
                !sessionForm.sessionDate ||
                !sessionForm.startTime ||
                !sessionForm.endTime
              }
              onClick={saveSessionSchedule}
            >
              {busy ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <Field label="Date" required>
            <input
              type="date"
              value={sessionForm.sessionDate}
              onChange={(event) =>
                setSessionForm((current) => ({
                  ...current,
                  sessionDate: event.target.value,
                }))
              }
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start time" required>
              <input
                type="time"
                value={sessionForm.startTime}
                onChange={(event) =>
                  setSessionForm((current) => ({
                    ...current,
                    startTime: event.target.value,
                  }))
                }
              />
            </Field>
            <Field label="End time" required>
              <input
                type="time"
                value={sessionForm.endTime}
                onChange={(event) =>
                  setSessionForm((current) => ({
                    ...current,
                    endTime: event.target.value,
                  }))
                }
              />
            </Field>
          </div>
          <div className="col-span-2 max-sm:col-span-1">
            <Field label="Meeting URL">
              <input
                type="url"
                value={sessionForm.meetingLink}
                placeholder="https://meet.google.com/..."
                onChange={(event) =>
                  setSessionForm((current) => ({
                    ...current,
                    meetingLink: event.target.value,
                  }))
                }
              />
            </Field>
          </div>
        </div>
      </Modal>
      <CancelSessionDialog
        key={cancellingSession?.id ?? "no-cancellation"}
        open={Boolean(cancellingSession)}
        error={feedback?.tone === "danger" ? feedback.text : null}
        busy={busy}
        onCancel={() => setCancellingSession(null)}
        onConfirm={cancelSession}
      />

      <Modal
        open={mentorDialogOpen}
        title={classDetail.mentor ? "Reassign mentor" : "Assign mentor"}
        description={`Choose the mentor responsible for ${classDetail.name}. Schedule conflicts are validated by the server.`}
        onClose={busy ? undefined : () => setMentorDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setMentorDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={busy || !mentorId} onClick={saveMentor}>
              {busy ? "Saving…" : "Save assignment"}
            </Button>
          </>
        }
      >
        <Field label="Mentor" required>
          <select
            value={mentorId}
            onChange={(event) => setMentorId(event.target.value)}
          >
            <option value="">Select a mentor</option>
            {(mentors.data || []).map((mentor) => (
              <option key={mentor.id} value={mentor.id}>
                {mentor.fullName || mentor.name} ({mentor.assignedClassesCount}{" "}
                active)
              </option>
            ))}
          </select>
        </Field>
      </Modal>
      <ConfirmDialog
        open={removingMentor}
        title="Remove mentor from class?"
        description="Upcoming sessions will follow the backend mentor-removal rule. You can assign another mentor afterward."
        confirmLabel="Remove mentor"
        busy={busy}
        onCancel={() => setRemovingMentor(false)}
        onConfirm={removeMentor}
      />
      {scheduleDialogOpen ? (
        <ClassScheduleDialog
          open
          classId={classDetail.id}
          className={classDetail.name}
          expectedClassUpdatedAt={classDetail.updatedAt}
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          scheduleSlots={classDetail.scheduleSlots}
          onClose={() => setScheduleDialogOpen(false)}
          onGenerated={handleSessionsGenerated}
        />
      ) : null}
      <ClassEditorDialog
        open={editingClass}
        classItem={classDetail}
        courseId={classDetail.courseId}
        courseName={classDetail.courseName}
        onClose={() => setEditingClass(false)}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
