import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ExternalLink, Pencil, UserRound } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  Field,
  InlineNotice,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Tabs,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import AcademicContextSwitcher from "@/features/coordinator/components/AcademicContextSwitcher";
import AcademicHierarchySummary from "@/features/coordinator/components/AcademicHierarchySummary";
import ClassScheduleDialog from "@/features/coordinator/components/ClassScheduleDialog";
import SessionTimeline from "@/features/coordinator/components/SessionTimeline";
import UpcomingSessions from "@/features/coordinator/components/UpcomingSessions";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import {
  EnrollmentMeter,
  MentorIdentity,
  ScheduleSummary,
} from "@/features/coordinator/components/ClassDirectoryCells";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import type { FeedbackMessage } from "@/shared/types/api";

type ClassWorkspaceView = "overview" | "sessions" | "schedule" | "mentor";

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
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [removingMentor, setRemovingMentor] = useState(false);
  const [mentorId, setMentorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sessionPresentation, setSessionPresentation] = useState<
    "table" | "timeline"
  >("table");
  const resource = useApiResource(
    (signal) => classesApi.get(id, { signal }),
    [id],
    { queryKey: coordinatorQueryKeys.classes.detail(id) },
  );
  const mentors = useApiResource(
    (signal) => classesApi.availableMentors({ signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.classes.mentors,
      enabled: view === "mentor" || mentorDialogOpen,
    },
  );
  const sessions = useApiResource(
    (signal) =>
      sessionsApi.list(
        {
          classId: id,
          pageNumber: sessionPage,
          pageSize: sessionPageSize,
        },
        { signal },
      ),
    [id, sessionPage, sessionPageSize],
    {
      queryKey: coordinatorQueryKeys.classes.sessions(id, [
        sessionPage,
        sessionPageSize,
      ]),
      enabled: view === "sessions" && Number.isInteger(id) && id > 0,
    },
  );
  const courseContext = useApiResource(
    (signal) => coursesApi.get(resource.data?.courseId || 0, { signal }),
    [resource.data?.courseId],
    {
      queryKey: coordinatorQueryKeys.courses.detail(
        resource.data?.courseId || 0,
      ),
      enabled: Boolean(resource.data?.courseId),
    },
  );

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid class identifier." }} />;
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const classDetail = resource.data;
  if (!classDetail)
    return <ErrorState error={{ message: "Class not found." }} />;

  const archived = classDetail.status === "Archived";
  const setupIssues = [
    !classDetail.mentor ? "Assign a mentor" : null,
    !classDetail.schedulePattern && !classDetail.scheduleSlots?.length
      ? "Configure the weekly schedule"
      : null,
    !classDetail.sessionsCount ? "Generate sessions" : null,
  ].filter((issue): issue is string => Boolean(issue));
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

  const sessionColumns: DataTableColumn<Session>[] = [
    { key: "sessionDate", label: "Date" },
    { key: "startTime", label: "Start" },
    { key: "endTime", label: "End" },
    {
      key: "status",
      label: "Status",
      render: (session) => <StatusBadge status={session.status} />,
    },
    {
      key: "meetingLink",
      label: "Meeting",
      render: (session) =>
        session.meetingLink ? (
          <a
            className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
            href={session.meetingLink}
            target="_blank"
            rel="noreferrer"
          >
            Open link <ExternalLink size={13} aria-hidden="true" />
          </a>
        ) : (
          "Not set"
        ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR · CLASS"
        title={classDetail.name}
        description={`${classDetail.courseName} · ${classDetail.programName}`}
        breadcrumbs={
          <CoordinatorBreadcrumbs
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
        meta={<StatusBadge status={classDetail.status} />}
        actions={
          !archived ? (
            <>
              <Button
                variant="secondary"
                icon={UserRound}
                onClick={openMentorDialog}
              >
                {classDetail.mentor ? "Reassign mentor" : "Assign mentor"}
              </Button>
              <Button
                icon={Pencil}
                onClick={() =>
                  navigate(
                    `${coordinatorRoutes.classes}?edit=${classDetail.id}&returnTo=${encodeURIComponent(coordinatorRoutes.class(classDetail.id))}`,
                  )
                }
              >
                Edit class
              </Button>
            </>
          ) : undefined
        }
      />
      <AcademicContextSwitcher
        ancestors={[
          {
            label: classDetail.programName,
            to: coordinatorRoutes.program(classDetail.programId),
          },
          {
            label: classDetail.courseName,
            to: coordinatorRoutes.course(classDetail.courseId),
          },
        ]}
        label="class"
        currentLabel={classDetail.name}
        value={classDetail.id}
        options={(courseContext.data?.classes || []).map((item) => ({
          id: item.id,
          label: item.name,
        }))}
        loading={courseContext.loading}
        onChange={(nextClassId) =>
          navigate(
            view === "sessions"
              ? coordinatorRoutes.classSessions(nextClassId)
              : view === "schedule"
                ? coordinatorRoutes.classSchedule(nextClassId)
                : view === "mentor"
                  ? coordinatorRoutes.classMentor(nextClassId)
                  : coordinatorRoutes.class(nextClassId),
          )
        }
      />
      <WorkspaceTabs
        label="Class workspace"
        items={[
          {
            label: "Overview",
            to: coordinatorRoutes.class(classDetail.id),
            end: true,
          },
          {
            label: "Sessions",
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
            title="Operational status"
            description="Mentor, enrollment, schedule, and session readiness for this class."
          >
            <AcademicHierarchySummary
              items={[
                {
                  label: "Active enrollment",
                  value: `${classDetail.activeEnrollmentsCount}/${classDetail.capacity}`,
                  note: "Current enrollment against capacity",
                },
                {
                  label: "Mentor",
                  value: classDetail.mentor ? "Assigned" : "Not set",
                  note:
                    classDetail.mentor?.fullName || "Open mentor assignment",
                  to: coordinatorRoutes.classMentor(classDetail.id),
                },
                {
                  label: "Upcoming sessions",
                  value: classDetail.upcomingSessionsCount,
                  note: `${classDetail.completedSessionsCount} completed so far`,
                  to: coordinatorRoutes.classSessions(classDetail.id),
                },
                {
                  label: "Weekly schedule",
                  value:
                    classDetail.schedulePattern ||
                    classDetail.scheduleSlots?.length
                      ? "Set"
                      : "Not set",
                  note: "Open the recurring schedule",
                  to: coordinatorRoutes.classSchedule(classDetail.id),
                },
              ]}
            />
          </Section>

          {setupIssues.length ? (
            <InlineNotice tone="warning" title="Class setup needs attention">
              {setupIssues.join(" · ")}
            </InlineNotice>
          ) : null}

          <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)] gap-6 max-lg:grid-cols-1">
            <Section title="Class delivery setup">
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                    Enrollment
                  </div>
                  <EnrollmentMeter
                    enrolled={classDetail.activeEnrollmentsCount}
                    capacity={classDetail.capacity}
                  />
                </div>
                <div>
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                    Mentor
                  </div>
                  <MentorIdentity name={classDetail.mentor?.fullName} />
                </div>
                <div className="sm:col-span-2">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                    Weekly schedule
                  </div>
                  <ScheduleSummary
                    pattern={classDetail.schedulePattern}
                    slots={classDetail.scheduleSlots}
                  />
                </div>
              </div>
              <dl className="mt-6 grid grid-cols-2 gap-6 border-t border-line pt-5 max-sm:grid-cols-1 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:font-semibold [&_dt]:text-[10px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
                <div>
                  <dt>Start date</dt>
                  <dd>{classDetail.startDate || "Not set"}</dd>
                </div>
                <div>
                  <dt>End date</dt>
                  <dd>{classDetail.endDate || "Not set"}</dd>
                </div>
                <div>
                  <dt>Total sessions</dt>
                  <dd>{classDetail.sessionsCount}</dd>
                </div>
                <div>
                  <dt>Capacity</dt>
                  <dd>{classDetail.capacity}</dd>
                </div>
              </dl>
            </Section>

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
          </div>
        </div>
      ) : null}

      {view === "sessions" ? (
        <Section
          title={`Sessions for ${classDetail.name}`}
          description="Individual sessions currently generated for this class."
          actions={
            <Button
              variant="secondary"
              onClick={() => navigate(contextualTimetableUrl)}
            >
              Open weekly timetable
            </Button>
          }
        >
          {sessions.loading ? (
            <SkeletonState />
          ) : sessions.error ? (
            <ErrorState error={sessions.error} onRetry={sessions.reload} />
          ) : (
            <>
              <Tabs
                label="Session presentation"
                items={[
                  { key: "table", label: "Table" },
                  { key: "timeline", label: "Timeline" },
                ]}
                active={sessionPresentation}
                onChange={(next) =>
                  setSessionPresentation(next as "table" | "timeline")
                }
              />
              {sessionPresentation === "table" ? (
                <DataTable
                  columns={sessionColumns}
                  rows={pageItems(sessions.data)}
                  emptyTitle="No sessions generated"
                  emptyText="Configure the recurring schedule before generating sessions."
                />
              ) : (
                <SessionTimeline sessions={pageItems(sessions.data)} />
              )}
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
                Configure schedule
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
            !archived ? (
              <Button icon={UserRound} onClick={openMentorDialog}>
                {classDetail.mentor ? "Reassign mentor" : "Assign mentor"}
              </Button>
            ) : undefined
          }
        >
          {classDetail.mentor ? (
            <div className="flex flex-wrap items-center justify-between gap-5 rounded-md border border-line bg-surface-muted p-5">
              <div>
                <MentorIdentity name={classDetail.mentor.fullName} />
                <div className="ml-[42px] mt-1 text-xs text-ink-muted">
                  {classDetail.mentor.email}
                </div>
              </div>
              {!archived ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setRemovingMentor(true)}
                >
                  Remove mentor
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-line p-8 text-center text-sm text-ink-muted">
              No mentor is currently assigned to this class.
            </div>
          )}
        </Section>
      ) : null}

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
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          onClose={() => setScheduleDialogOpen(false)}
          onGenerated={handleSessionsGenerated}
        />
      ) : null}
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
