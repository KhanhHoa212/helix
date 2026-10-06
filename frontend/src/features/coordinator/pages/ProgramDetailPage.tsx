import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  Copy,
  HelpCircle,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState, StatusBadge, Toast } from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import ProgramCourseDirectory from "@/features/coordinator/components/ProgramCourseDirectory";
import { useWorkspacePagination } from "@/features/coordinator/hooks/useWorkspacePagination";
import { useWorkspaceSection } from "@/features/coordinator/hooks/useWorkspaceSection";
import {
  AcademicEntityLink,
  WorkspaceBackLink,
} from "@/features/coordinator/components/AcademicNavigation";
import ProgramEditorDialog from "@/features/coordinator/components/ProgramEditorDialog";
import DuplicateProgramDialog from "@/features/coordinator/components/DuplicateProgramDialog";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { normalizeApiError } from "@/shared/api/apiError";
import type { FeedbackMessage } from "@/shared/types/api";

export default function ProgramDetailPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { programId } = useParams();
  const [editingProgram, setEditingProgram] = useState(false);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [duplicatingProgram, setDuplicatingProgram] = useState(false);
  const [lifecycleAction, setLifecycleAction] = useState<
    "archive" | "restore" | "delete" | null
  >(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const id = Number(programId);
  const { pageNumber, pageSize, setPageNumber, setPageSize } =
    useWorkspacePagination();
  const programResource = useApiResource(
    (signal) => programsApi.get(id, { signal }),
    [id],
    {
      queryKey: coordinatorQueryKeys.programs.detail(id),
      enabled: Number.isSafeInteger(id) && id > 0,
    },
  );
  const coursesResource = useApiResource(
    (signal) =>
      coursesApi.list({ programId: id, pageNumber, pageSize }, { signal }),
    [id, pageNumber, pageSize],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "program",
        id,
        pageNumber,
        pageSize,
      ]),
      enabled: Boolean(programResource.data),
    },
  );

  useWorkspaceSection("courses", Boolean(programResource.data));

  if (!Number.isSafeInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid program identifier." }} />;
  }
  if (programResource.loading) return <SkeletonState />;
  if (programResource.error) {
    return (
      <ErrorState
        error={programResource.error}
        onRetry={programResource.reload}
      />
    );
  }
  const program = programResource.data;
  if (!program) return <ErrorState error={{ message: "Program not found." }} />;
  const applyLifecycleAction = async () => {
    if (!lifecycleAction || lifecycleBusy) return;
    setLifecycleError(null);
    setLifecycleBusy(true);
    setFeedback(null);
    try {
      if (lifecycleAction === "archive") {
        await programsApi.archive(program.id);
      } else if (lifecycleAction === "restore") {
        await programsApi.restore(program.id);
      } else {
        await programsApi.deletePermanently(program.id);
      }

      await invalidateAcademicOperations(queryClient);

      if (lifecycleAction === "delete") {
        navigate(coordinatorRoutes.programs, { replace: true });
        return;
      }

      const completedAction = lifecycleAction;
      setLifecycleAction(null);
      setFeedback({
        tone: "success",
        text:
          completedAction === "archive"
            ? "Program archived."
            : "Program restored as Draft.",
      });
    } catch (error) {
      setLifecycleError(normalizeApiError(error).message);
    } finally {
      setLifecycleBusy(false);
    }
  };
  const readinessIssues = program.readinessIssues ?? [];
  const visibleReadinessIssues = readinessIssues.slice(0, 3);

  // Derived stats
  const enrollPct =
    program.totalCapacity > 0
      ? Math.round(
          (program.activeEnrollmentsCount / program.totalCapacity) * 100,
        )
      : 0;

  return (
    <>
      {/* ── Page header ──────────────────────────────────────────────── */}
      <div className="-mx-5 -mt-6 mb-6 bg-white sm:-mx-8 sm:-mt-8 px-5 pt-6 sm:px-8 sm:pt-8 pb-1 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border-b border-black/[0.04]">
        <WorkspaceBackLink />
        <Breadcrumbs
          items={[
            { label: "Programs", to: coordinatorRoutes.programs },
            { label: program.name },
          ]}
        />
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[28px] font-black text-brand-950">
                {program.name}
              </h1>
              <StatusBadge status={program.status} />
            </div>
            {program.description ? (
              <p className="mt-2 text-[14.5px] text-ink-muted">
                {program.description}
              </p>
            ) : null}
            {/* Stats strip — labeled metric blocks */}
            {/* Stats strip — labeled metric blocks */}
            <div className="mt-5 flex flex-wrap items-center gap-6">
              <div className="grid gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                  Courses
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-[22px] font-black leading-none text-brand-900">
                    {program.courses.length}
                  </span>
                  <span className="text-[13px] font-semibold text-ink-muted">
                    {program.classesCount}{" "}
                    {program.classesCount === 1 ? "class" : "classes"}
                  </span>
                </div>
              </div>

              <div className="h-8 w-px bg-black/[0.08]" aria-hidden="true" />

              <div className="grid gap-1 min-w-[140px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                    Enrollment
                  </span>
                  {program.totalCapacity > 0 && (
                    <span className="text-[11px] font-bold text-ink-muted">
                      {enrollPct}%
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      "text-[22px] font-black leading-none",
                      enrollPct >= 90 ? "text-[#d65518]" : "text-brand-900",
                    )}
                  >
                    {program.activeEnrollmentsCount}
                  </span>
                  {program.totalCapacity > 0 && (
                    <span className="text-[13px] font-semibold text-ink-muted">
                      /{program.totalCapacity}
                    </span>
                  )}
                </div>
                {program.totalCapacity > 0 && (
                  <div
                    className="mt-1 h-[5px] w-full overflow-hidden rounded-full bg-[#e5eaed]"
                    role="progressbar"
                    aria-valuenow={enrollPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full transition-all duration-500",
                        enrollPct >= 90
                          ? "bg-gradient-to-r from-[#ea580c] to-[#d65518]"
                          : enrollPct === 0
                            ? "bg-[#d0dce5]"
                            : "bg-gradient-to-r from-[#1f796b] to-[#36aa92]",
                      )}
                      style={{ width: `${enrollPct}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="h-8 w-px bg-black/[0.08]" aria-hidden="true" />

              <div className="grid gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                  Upcoming
                </span>
                <div className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      "text-[22px] font-black leading-none",
                      program.upcomingSessionsCount > 0
                        ? "text-brand-900"
                        : "text-ink-muted",
                    )}
                  >
                    {program.upcomingSessionsCount}
                  </span>
                  <span className="text-[13px] font-semibold text-ink-muted">
                    sessions
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {program.status !== "Archived" ? (
              <>
                <Button
                  variant="secondary"
                  icon={Pencil}
                  onClick={() => setEditingProgram(true)}
                >
                  Edit program
                </Button>
                <Button
                  icon={Plus}
                  disabled={program.status === "Completed"}
                  title={
                    program.status === "Completed"
                      ? "Completed programs cannot receive new courses."
                      : undefined
                  }
                  onClick={() => setCreatingCourse(true)}
                >
                  Create course
                </Button>
              </>
            ) : null}
            <ActionMenu
              label={`Actions for ${program.name}`}
              items={[
                {
                  label: "Duplicate program",
                  icon: Copy,
                  onSelect: () => setDuplicatingProgram(true),
                },
                ...(program.status !== "Archived"
                  ? [
                      {
                        label: "Archive program",
                        icon: Archive,
                        tone: "danger" as const,
                        onSelect: () => setLifecycleAction("archive"),
                      },
                    ]
                  : [
                      {
                        label: "Restore as Draft",
                        icon: RotateCcw,
                        onSelect: () => setLifecycleAction("restore"),
                      },
                    ]),
                ...(program.courses.length === 0
                  ? [
                      {
                        label: "Delete permanently",
                        icon: Trash2,
                        tone: "danger" as const,
                        onSelect: () => setLifecycleAction("delete"),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
        <div className="h-6" />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* ── Operational Readiness ─────────────────────────────────── */}
          <section
            className="overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]"
            aria-labelledby="program-readiness-title"
          >
            <div
              className={cn(
                "border-b border-black/[0.04] px-5 py-4",
                program.classesCount > 0 &&
                  (program.classesMissingMentorCount > 0 ||
                    program.classesMissingScheduleCount > 0)
                  ? "bg-[#fff7f6]"
                  : "bg-brand-50/30",
              )}
            >
              <div className="flex items-center gap-2.5">
                {program.classesCount === 0 ? (
                  <CircleDashed
                    className="shrink-0 text-ink-subtle"
                    size={18}
                    aria-hidden="true"
                  />
                ) : program.classesMissingMentorCount > 0 ||
                  program.classesMissingScheduleCount > 0 ? (
                  <AlertTriangle
                    className="shrink-0 text-[#d65518]"
                    size={18}
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="shrink-0 text-[#25a58f]"
                    size={18}
                    aria-hidden="true"
                  />
                )}
                <h2
                  className="m-0 text-[15px] font-extrabold text-brand-950"
                  id="program-readiness-title"
                >
                  Operational readiness
                </h2>
              </div>
            </div>
            <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_200px]">
              {/* Left: readiness status */}
              <div className="px-5 py-4">
                {program.classesCount === 0 ? (
                  <p className="m-0 text-[13px] text-ink-muted">
                    No classes are available to evaluate yet. Add classes inside
                    a course to begin delivery setup.
                  </p>
                ) : program.classesMissingMentorCount > 0 ||
                  program.classesMissingScheduleCount > 0 ? (
                  <div className="grid gap-3 text-[13px]">
                    {/* Issue summary pills */}
                    <div className="flex flex-wrap gap-2">
                      {program.classesMissingMentorCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--red-200)] bg-[var(--red-50)] px-3 py-1 text-[12px] font-semibold text-[var(--red-700)]">
                          <AlertTriangle size={11} aria-hidden="true" />
                          {program.classesMissingMentorCount} mentor{" "}
                          {program.classesMissingMentorCount === 1
                            ? "issue"
                            : "issues"}
                        </span>
                      )}
                      {program.classesMissingScheduleCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--red-200)] bg-[var(--red-50)] px-3 py-1 text-[12px] font-semibold text-[var(--red-700)]">
                          <AlertTriangle size={11} aria-hidden="true" />
                          {program.classesMissingScheduleCount} schedule{" "}
                          {program.classesMissingScheduleCount === 1
                            ? "issue"
                            : "issues"}
                        </span>
                      )}
                    </div>
                    {/* Class chips */}
                    {visibleReadinessIssues.length ? (
                      <div className="flex flex-wrap gap-2">
                        {visibleReadinessIssues.map((issue) => {
                          const issueLabel = [
                            issue.missingMentor ? "Mentor" : null,
                            issue.missingSchedule ? "Schedule" : null,
                          ]
                            .filter(Boolean)
                            .join(" + ");

                          return (
                            <AcademicEntityLink
                              key={issue.classId}
                              className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-[var(--red-200)] bg-white px-3 py-1.5 text-[13px] font-semibold text-ink transition-colors hover:border-[var(--red-300)] hover:bg-[var(--red-50)]"
                              to={`${issue.missingMentor ? coordinatorRoutes.classMentor(issue.classId) : coordinatorRoutes.classSchedule(issue.classId)}?programId=${program.id}`}
                            >
                              <span className="truncate">
                                {issue.className}
                              </span>
                              <span className="shrink-0 rounded-full bg-[var(--red-100)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--red-700)]">
                                {issueLabel}
                              </span>
                            </AcademicEntityLink>
                          );
                        })}
                      </div>
                    ) : null}
                    <Link
                      className="w-fit text-[13px] font-bold text-brand-700 hover:underline"
                      to={`${coordinatorRoutes.classes}?programId=${program.id}`}
                    >
                      View all program classes →
                    </Link>
                  </div>
                ) : (
                  <p className="m-0 text-[13px] text-ink-muted">
                    No missing mentor or schedule reported for upcoming or
                    in-progress classes.
                  </p>
                )}
              </div>

              {/* Right: next session */}
              <div className="flex items-start gap-3 border-line px-5 py-4 lg:border-l">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                  <CalendarClock size={17} aria-hidden="true" />
                </div>
                <div className="grid gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
                    Next session
                  </span>
                  {program.nextSessionDate && program.nextSessionStartTime ? (
                    <>
                      <strong className="text-[13px] font-semibold text-ink">
                        {formatDate(program.nextSessionDate)}
                      </strong>
                      <span className="text-xs text-ink-muted">
                        {program.nextSessionStartTime}
                      </span>
                    </>
                  ) : (
                    <span className="text-[13px] font-medium text-ink-muted">
                      No upcoming session
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
          <section
            id="courses"
            className="scroll-mt-28 overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/[0.04] px-5 py-4">
              <div className="grid gap-0.5">
                <h2 className="m-0 text-[15px] font-extrabold text-brand-950">
                  Courses in this program
                </h2>
                <p className="m-0 text-[13px] text-ink-muted">
                  Open a course to manage its classes, or find classes across
                  this program.
                </p>
              </div>
              <Link
                className="text-sm font-bold text-brand-700 hover:underline"
                to={`${coordinatorRoutes.classes}?programId=${program.id}`}
              >
                View program classes →
              </Link>
            </div>
            {coursesResource.loading ? (
              <SkeletonState />
            ) : coursesResource.error ? (
              <ErrorState
                error={coursesResource.error}
                onRetry={coursesResource.reload}
              />
            ) : pageItems(coursesResource.data).length ? (
              <ProgramCourseDirectory
                courses={pageItems(coursesResource.data)}
              />
            ) : (
              <div className="p-6">
                <EmptyState
                  title="No courses in this program"
                  description="Create the first course to begin building this program's academic structure."
                  action={
                    program.status !== "Archived" &&
                    program.status !== "Completed" ? (
                      <Button
                        className="mt-4"
                        icon={Plus}
                        onClick={() => setCreatingCourse(true)}
                      >
                        Create course
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            )}
            {!coursesResource.loading && !coursesResource.error ? (
              <Pagination
                page={pageNumber}
                totalPages={pageCount(coursesResource.data)}
                totalCount={coursesResource.data?.totalCount}
                pageSize={pageSize}
                disabled={coursesResource.refreshing}
                onChange={setPageNumber}
                onPageSizeChange={setPageSize}
              />
            ) : null}
          </section>
        </div>

        <div className="space-y-6 lg:col-span-1">
          <aside className="rounded-[20px] border border-line bg-[#f9fbfc] px-5 py-5">
            <h2 className="mb-4 text-sm font-bold text-ink">
              Program information
            </h2>
            <dl className="grid gap-y-3 [&_dd]:m-0 [&_dd]:mt-0.5 [&_dd]:break-words [&_dd]:text-[13px] [&_dd]:font-semibold [&_dd]:text-ink [&_dt]:text-[11px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
              <div>
                <dt>Duration</dt>
                <dd>
                  {program.startDate ? formatDate(program.startDate) : "TBD"} –{" "}
                  {program.endDate ? formatDate(program.endDate) : "TBD"}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5">
                  <span>Coordinator</span>
                  <span
                    className="inline-flex cursor-help text-ink-subtle hover:text-ink"
                    title="This reference does not restrict access; all coordinators can manage the program."
                  >
                    <HelpCircle size={13} aria-hidden="true" />
                  </span>
                </dt>
                <dd>{program.coordinatorName || "Not assigned"}</dd>
              </div>
              <div>
                <dt>Hope School Link</dt>
                <dd>{program.hopeSchoolLink || "Not set"}</dd>
              </div>
            </dl>

            {/* Enrollment summary */}
            {program.totalCapacity > 0 && (
              <>
                <div className="my-4 border-t border-line" />
                <div className="grid gap-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-ink-subtle">
                      Capacity
                    </span>
                    <span className="font-semibold text-ink">
                      {program.activeEnrollmentsCount}/{program.totalCapacity}{" "}
                      enrolled
                    </span>
                  </div>
                  <div
                    className="h-[6px] overflow-hidden rounded-full bg-[#e5eaed]"
                    role="progressbar"
                    aria-label={`${enrollPct}% capacity filled`}
                    aria-valuenow={enrollPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        enrollPct >= 90
                          ? "bg-[var(--orange-600)]"
                          : enrollPct === 0
                            ? "bg-[#d0dce5]"
                            : "bg-brand-600",
                      )}
                      style={{ width: `${enrollPct}%` }}
                    />
                  </div>
                  <p className="m-0 text-xs text-ink-subtle">
                    {enrollPct}% of total capacity across all classes
                  </p>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
      <ProgramEditorDialog
        open={editingProgram}
        program={program}
        onClose={() => setEditingProgram(false)}
      />
      {duplicatingProgram ? (
        <DuplicateProgramDialog
          open
          sourceProgram={program}
          onClose={() => setDuplicatingProgram(false)}
          onDuplicated={(result) =>
            navigate(coordinatorRoutes.program(result.createdProgramId))
          }
        />
      ) : null}
      <CourseEditorDialog
        open={creatingCourse}
        programId={program.id}
        programName={program.name}
        onClose={() => setCreatingCourse(false)}
      />
      <ConfirmDialog
        open={Boolean(lifecycleAction)}
        title={
          lifecycleAction === "archive"
            ? "Archive program?"
            : lifecycleAction === "restore"
              ? "Restore program as Draft?"
              : "Delete unused program permanently?"
        }
        description={
          lifecycleAction === "archive"
            ? "The program will become read-only. Active courses, operational classes, and active enrollments must be resolved first. Existing records are retained."
            : lifecycleAction === "restore"
              ? "The program will return as Draft so its structure can be reviewed before activation. Child courses remain archived."
              : "This permanently removes the program and cannot be undone. Only a program with no courses can be deleted."
        }
        confirmLabel={
          lifecycleAction === "archive"
            ? "Archive program"
            : lifecycleAction === "restore"
              ? "Restore as Draft"
              : "Delete permanently"
        }
        tone={lifecycleAction === "restore" ? "primary" : "danger"}
        busy={lifecycleBusy}
        error={lifecycleError}
        onCancel={() => {
          setLifecycleAction(null);
          setLifecycleError(null);
        }}
        onConfirm={applyLifecycleAction}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
