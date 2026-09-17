import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ExternalLink, Pencil, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  Field,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import { EnrollmentMeter, MentorIdentity, ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type { ClassSessionSummary } from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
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
  const [removingMentor, setRemovingMentor] = useState(false);
  const [mentorId, setMentorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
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

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid class identifier." }} />;
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const classDetail = resource.data;
  if (!classDetail) return <ErrorState error={{ message: "Class not found." }} />;

  const archived = classDetail.status === "Archived";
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
      await queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.classes.all });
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
      await queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.classes.all });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };

  const sessionColumns: DataTableColumn<ClassSessionSummary>[] = [
    { key: "sessionDate", label: "Date" },
    { key: "startTime", label: "Start" },
    { key: "endTime", label: "End" },
    { key: "status", label: "Status", render: (session) => <StatusBadge status={session.status} /> },
    {
      key: "meetingLink",
      label: "Meeting",
      render: (session) => session.meetingLink ? (
        <a className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline" href={session.meetingLink} target="_blank" rel="noreferrer">
          Open link <ExternalLink size={13} aria-hidden="true" />
        </a>
      ) : "Not set",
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
              { label: classDetail.programName, to: coordinatorRoutes.program(classDetail.programId) },
              { label: classDetail.courseName, to: coordinatorRoutes.course(classDetail.courseId) },
              { label: classDetail.name },
            ]}
          />
        }
        meta={<StatusBadge status={classDetail.status} />}
        actions={
          !archived ? (
            <>
              <Button variant="secondary" icon={UserRound} onClick={openMentorDialog}>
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
      <WorkspaceTabs
        label="Class workspace"
        items={[
          { label: "Overview", to: coordinatorRoutes.class(classDetail.id), end: true },
          { label: "Sessions", to: coordinatorRoutes.classSessions(classDetail.id) },
          { label: "Schedule", to: coordinatorRoutes.classSchedule(classDetail.id) },
          { label: "Mentor", to: coordinatorRoutes.classMentor(classDetail.id) },
        ]}
      />

      {view === "overview" ? (
        <div className="grid grid-cols-2 gap-6 max-lg:grid-cols-1">
          <Section title="Class overview">
            <div className="grid gap-6 sm:grid-cols-2">
              <div><div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">Enrollment</div><EnrollmentMeter enrolled={classDetail.activeEnrollmentsCount} capacity={classDetail.capacity} /></div>
              <div><div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">Mentor</div><MentorIdentity name={classDetail.mentor?.fullName} /></div>
              <div className="sm:col-span-2"><div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">Weekly schedule</div><ScheduleSummary pattern={classDetail.schedulePattern} slots={classDetail.scheduleSlots} /></div>
            </div>
          </Section>
          <Section title="Delivery period">
            <dl className="grid grid-cols-2 gap-6 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:font-semibold [&_dt]:text-[10px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
              <div><dt>Start date</dt><dd>{classDetail.startDate || "Not set"}</dd></div>
              <div><dt>End date</dt><dd>{classDetail.endDate || "Not set"}</dd></div>
              <div><dt>Sessions</dt><dd>{classDetail.sessions.length}</dd></div>
              <div><dt>Capacity</dt><dd>{classDetail.capacity}</dd></div>
            </dl>
          </Section>
        </div>
      ) : null}

      {view === "sessions" ? (
        <Section
          title="Sessions"
          description="Individual sessions currently generated for this class."
          actions={<Button variant="secondary" onClick={() => navigate(`${coordinatorRoutes.sessions}?classId=${classDetail.id}`)}>Open weekly timetable</Button>}
        >
          <DataTable columns={sessionColumns} rows={[...classDetail.sessions]} emptyTitle="No sessions generated" emptyText="Configure the recurring schedule before generating sessions." />
        </Section>
      ) : null}

      {view === "schedule" ? (
        <Section
          title="Recurring schedule"
          description="The weekly pattern used when generating concrete sessions."
          actions={classDetail.status === "Upcoming" || classDetail.status === "InProgress" ? <Button icon={CalendarPlus} onClick={() => navigate(`${coordinatorRoutes.classes}?schedule=${classDetail.id}&returnTo=${encodeURIComponent(coordinatorRoutes.classSchedule(classDetail.id))}`)}>Configure schedule</Button> : undefined}
        >
          <ScheduleSummary pattern={classDetail.schedulePattern} slots={classDetail.scheduleSlots} />
          <div className="mt-5 border-t border-line pt-5 text-sm text-ink-muted">
            Delivery period: <strong className="text-ink">{classDetail.startDate || "Not set"}</strong> to <strong className="text-ink">{classDetail.endDate || "Not set"}</strong>
          </div>
        </Section>
      ) : null}

      {view === "mentor" ? (
        <Section
          title="Mentor assignment"
          description="The assigned mentor is synchronized to upcoming sessions by the backend."
          actions={!archived ? <Button icon={UserRound} onClick={openMentorDialog}>{classDetail.mentor ? "Reassign mentor" : "Assign mentor"}</Button> : undefined}
        >
          {classDetail.mentor ? (
            <div className="flex flex-wrap items-center justify-between gap-5 rounded-md border border-line bg-surface-muted p-5">
              <div><MentorIdentity name={classDetail.mentor.fullName} /><div className="ml-[42px] mt-1 text-xs text-ink-muted">{classDetail.mentor.email}</div></div>
              {!archived ? <Button variant="ghost" disabled={busy} onClick={() => setRemovingMentor(true)}>Remove mentor</Button> : null}
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-line p-8 text-center text-sm text-ink-muted">No mentor is currently assigned to this class.</div>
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
            <Button variant="secondary" disabled={busy} onClick={() => setMentorDialogOpen(false)}>Cancel</Button>
            <Button disabled={busy || !mentorId} onClick={saveMentor}>{busy ? "Saving…" : "Save assignment"}</Button>
          </>
        }
      >
        <Field label="Mentor" required>
          <select value={mentorId} onChange={(event) => setMentorId(event.target.value)}>
            <option value="">Select a mentor</option>
            {(mentors.data || []).map((mentor) => (
              <option key={mentor.id} value={mentor.id}>{mentor.fullName || mentor.name} ({mentor.assignedClassesCount} active)</option>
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
      {feedback ? <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>{feedback.text}</Toast> : null}
    </>
  );
}
