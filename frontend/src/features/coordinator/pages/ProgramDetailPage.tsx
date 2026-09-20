import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  HelpCircle,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState, Section, StatusBadge } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import AcademicStructureExplorer from "@/features/coordinator/components/AcademicStructureExplorer";
import ProgramCourseDirectory from "@/features/coordinator/components/ProgramCourseDirectory";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

export default function ProgramDetailPage() {
  const { programId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const id = Number(programId);
  const showingCourses = location.pathname.endsWith("/courses");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const programResource = useApiResource(
    (signal) => programsApi.get(id, { signal }),
    [id],
    { queryKey: coordinatorQueryKeys.programs.detail(id) },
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
      enabled: showingCourses,
    },
  );

  if (!Number.isInteger(id) || id <= 0) {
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
  const previewCourses = program.courses.slice(0, 5);
  const readinessIssues = program.readinessIssues ?? [];
  const visibleReadinessIssues = readinessIssues.slice(0, 3);

  // Derived stats
  const enrollPct =
    program.totalCapacity > 0
      ? Math.round((program.activeEnrollmentsCount / program.totalCapacity) * 100)
      : 0;

  return (
    <>
      {/* ── Page header ──────────────────────────────────────────────── */}
      <div className="-mx-5 -mt-6 mb-6 border-b border-line bg-white sm:-mx-8 sm:-mt-8 px-5 pt-6 sm:px-8 sm:pt-8">
        <CoordinatorBreadcrumbs
          items={[
            { label: "Programs", to: coordinatorRoutes.programs },
            { label: program.name },
          ]}
        />
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-extrabold text-ink">
                {program.name}
              </h1>
              <StatusBadge status={program.status} />
            </div>
            {program.description ? (
              <p className="mt-1 text-sm text-ink-muted">
                {program.description}
              </p>
            ) : null}
            {/* Stats strip — labeled metric blocks */}
            <div className="mt-5 flex flex-wrap gap-5">
              <div className="grid gap-0.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
                  Courses
                </span>
                <div className="flex items-baseline gap-1.5">
                  <BookOpen size={14} className="mb-0.5 shrink-0 text-brand-600" aria-hidden="true" />
                  <span className="text-[22px] font-extrabold leading-none text-ink">
                    {program.courses.length}
                  </span>
                  <span className="text-xs text-ink-subtle">
                    {program.classesCount} {program.classesCount === 1 ? "class" : "classes"}
                  </span>
                </div>
              </div>
              <div className="w-px self-stretch bg-line" aria-hidden="true" />
              <div className="grid min-w-[140px] gap-0.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
                  Enrollment
                </span>
                <div className="flex items-baseline gap-1.5">
                  <Users size={14} className="mb-0.5 shrink-0 text-brand-600" aria-hidden="true" />
                  <span
                    className={cn(
                      "text-[22px] font-extrabold leading-none",
                      enrollPct >= 90 ? "text-[var(--orange-700)]" : "text-ink",
                    )}
                  >
                    {program.activeEnrollmentsCount}
                  </span>
                  {program.totalCapacity > 0 && (
                    <span className="text-xs text-ink-subtle">
                      /{program.totalCapacity} · {enrollPct}%
                    </span>
                  )}
                </div>
                {program.totalCapacity > 0 && (
                  <div
                    className="mt-1 h-[4px] w-[120px] overflow-hidden rounded-full bg-[#e5eaed]"
                    role="progressbar"
                    aria-label={`${enrollPct}% enrolled`}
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
                )}
              </div>
              <div className="w-px self-stretch bg-line" aria-hidden="true" />
              <div className="grid gap-0.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
                  Upcoming
                </span>
                <div className="flex items-baseline gap-1.5">
                  <CalendarClock
                    size={14}
                    className={cn(
                      "mb-0.5 shrink-0",
                      program.upcomingSessionsCount > 0
                        ? "text-brand-600"
                        : "text-ink-subtle",
                    )}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "text-[22px] font-extrabold leading-none",
                      program.upcomingSessionsCount > 0
                        ? "text-ink"
                        : "text-ink-muted",
                    )}
                  >
                    {program.upcomingSessionsCount}
                  </span>
                  <span className="text-xs text-ink-subtle">sessions</span>
                </div>
              </div>
            </div>
          </div>
          {program.status !== "Archived" ? (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="secondary"
                icon={Pencil}
                onClick={() =>
                  navigate(
                    `${coordinatorRoutes.programs}?edit=${program.id}&returnTo=${encodeURIComponent(location.pathname)}`,
                  )
                }
              >
                Edit program
              </Button>
              <Button
                icon={Plus}
                onClick={() =>
                  navigate(
                    `${coordinatorRoutes.courses}?programId=${program.id}&create=1&returnTo=${encodeURIComponent(coordinatorRoutes.programCourses(program.id))}`,
                  )
                }
              >
                Create course
              </Button>
            </div>
          ) : null}
        </div>
        <WorkspaceTabs
          label="Program workspace"
          showLabel={false}
          className="mb-0 mt-6 border-b-0 px-0 sm:px-0"
          items={[
            {
              label: "Overview",
              to: coordinatorRoutes.program(program.id),
              end: true,
            },
            {
              label: "Courses",
              to: coordinatorRoutes.programCourses(program.id),
            },
          ]}
        />
      </div>

      {showingCourses ? (
        coursesResource.loading ? (
          <SkeletonState />
        ) : coursesResource.error ? (
          <ErrorState
            error={coursesResource.error}
            onRetry={coursesResource.reload}
          />
        ) : (
          <div className="space-y-4">
            <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
              <div className="border-b border-line bg-surface-muted/40 px-5 py-4">
                <h2 className="m-0 text-base font-bold text-ink">
                  Courses in this program
                </h2>
                <p className="mb-0 mt-1 text-[13px] text-ink-muted">
                  Review class capacity, delivery readiness, and session
                  activity.
                </p>
              </div>
              <ProgramCourseDirectory
                courses={pageItems(coursesResource.data)}
              />
            </section>
            <Pagination
              page={pageNumber}
              totalPages={pageCount(coursesResource.data)}
              totalCount={coursesResource.data?.totalCount}
              pageSize={pageSize}
              hideOnSinglePage
              onChange={setPageNumber}
              onPageSizeChange={(nextPageSize) => {
                setPageSize(nextPageSize);
                setPageNumber(1);
              }}
            />
          </div>
        )
      ) : (
        <div className="space-y-5">
          {/* ── Operational Readiness ─────────────────────────────────── */}
          <section
            className="overflow-hidden rounded-xl border border-line bg-white shadow-sm"
            aria-labelledby="program-readiness-title"
          >
            <div
              className={cn(
                "border-b border-line px-5 py-3.5",
                program.classesCount > 0 &&
                  (program.classesMissingMentorCount > 0 ||
                    program.classesMissingScheduleCount > 0)
                  ? "bg-[#fff7f6]"
                  : "bg-surface-muted/40",
              )}
            >
              <div className="flex items-center gap-2">
                {program.classesCount === 0 ? (
                  <CircleDashed
                    className="shrink-0 text-ink-subtle"
                    size={16}
                    aria-hidden="true"
                  />
                ) : program.classesMissingMentorCount > 0 ||
                  program.classesMissingScheduleCount > 0 ? (
                  <AlertTriangle
                    className="shrink-0 text-[var(--red-700)]"
                    size={16}
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="shrink-0 text-[var(--green-700)]"
                    size={16}
                    aria-hidden="true"
                  />
                )}
                <h2
                  className="m-0 text-sm font-bold text-ink"
                  id="program-readiness-title"
                >
                  Operational readiness
                </h2>
              </div>
            </div>
            <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_240px]">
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
                            <Link
                              key={issue.classId}
                              className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-[var(--red-200)] bg-white px-3 py-1.5 text-[13px] font-semibold text-ink transition-colors hover:border-[var(--red-300)] hover:bg-[var(--red-50)]"
                              to={coordinatorRoutes.class(issue.classId)}
                            >
                              <span className="truncate">{issue.className}</span>
                              <span className="shrink-0 rounded-full bg-[var(--red-100)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--red-700)]">
                                {issueLabel}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}
                    <Link
                      className="w-fit text-[13px] font-bold text-brand-700 hover:underline"
                      to={`${coordinatorRoutes.classes}?programId=${program.id}`}
                    >
                      {readinessIssues.length > visibleReadinessIssues.length
                        ? `View ${readinessIssues.length - visibleReadinessIssues.length} more issues →`
                        : "View all program classes →"}
                    </Link>
                  </div>
                ) : (
                  <p className="m-0 text-[13px] text-ink-muted">
                    Every class has a mentor and recurring schedule configured.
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

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3 lg:gap-6">
            <div className="lg:col-span-2">
              <Section
                title="Courses in this program"
                description={
                  program.courses.length > previewCourses.length
                    ? `Showing ${previewCourses.length} of ${program.courses.length} courses.`
                    : "Open a course to continue through the academic structure."
                }
                actions={
                  program.courses.length ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        navigate(coordinatorRoutes.programCourses(program.id))
                      }
                    >
                      View all courses
                    </Button>
                  ) : undefined
                }
              >
                {previewCourses.length ? (
                  <AcademicStructureExplorer courses={previewCourses} />
                ) : (
                  <EmptyState
                    title="No courses in this program"
                    description="Create the first course to begin building this program's academic structure."
                    action={
                      program.status !== "Archived" ? (
                        <Button
                          className="mt-4"
                          icon={Plus}
                          onClick={() =>
                            navigate(
                              `${coordinatorRoutes.courses}?programId=${program.id}&create=1&returnTo=${encodeURIComponent(location.pathname)}`,
                            )
                          }
                        >
                          Create course
                        </Button>
                      ) : undefined
                    }
                  />
                )}
              </Section>
            </div>

            <div className="space-y-5 lg:col-span-1">
              <aside className="rounded-xl border border-line bg-white px-5 py-5 shadow-sm">
                <h2 className="mb-4 text-sm font-bold text-ink">
                  Program information
                </h2>
                <dl className="grid gap-y-4 [&_dd]:m-0 [&_dd]:mt-0.5 [&_dd]:break-words [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-ink [&_dt]:text-[11px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
                  <div>
                    <dt>Duration</dt>
                    <dd>
                      {program.startDate
                        ? formatDate(program.startDate)
                        : "TBD"}{" "}
                      –{" "}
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
        </div>
      )}
    </>
  );
}
