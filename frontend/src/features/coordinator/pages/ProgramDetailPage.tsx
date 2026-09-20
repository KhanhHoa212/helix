import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CircleDashed,
  HelpCircle,
  Pencil,
  Plus,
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

  return (
    <>
      <div className="-mx-5 -mt-6 mb-6 border-b border-line bg-white sm:-mx-8 sm:-mt-8 px-5 pt-6 sm:px-8 sm:pt-8">
        <CoordinatorBreadcrumbs
          items={[
            { label: "Programs", to: coordinatorRoutes.programs },
            { label: program.name },
          ]}
        />
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-extrabold text-ink">
                {program.name}
              </h1>
              <StatusBadge status={program.status} />
            </div>
            {program.description ? (
              <p className="mt-1.5 text-sm font-medium text-ink-muted">
                {program.description}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-ink-subtle">
              <span className="flex items-center gap-2">
                <span className="text-ink font-semibold">
                  {program.courses.length}
                </span>{" "}
                Courses
              </span>
              <span className="flex items-center gap-2">
                <span className="text-ink font-semibold">
                  {program.classesCount}
                </span>{" "}
                Classes
              </span>
              <span className="flex items-center gap-2">
                <span className="text-ink font-semibold">
                  {program.activeEnrollmentsCount}
                  {program.totalCapacity > 0 ? `/${program.totalCapacity}` : ""}
                </span>{" "}
                Enrolled
              </span>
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
            <section className="overflow-hidden rounded-lg border border-line bg-white shadow-xs">
              <div className="border-b border-line px-5 py-4">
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
        <div className="space-y-6">
          <section
            className="grid gap-4 rounded-lg border border-line bg-white px-5 py-4 shadow-xs lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
            aria-labelledby="program-readiness-title"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {program.classesCount === 0 ? (
                  <CircleDashed
                    className="shrink-0 text-ink-subtle"
                    size={18}
                    aria-hidden="true"
                  />
                ) : program.classesMissingMentorCount > 0 ||
                  program.classesMissingScheduleCount > 0 ? (
                  <AlertTriangle
                    className="shrink-0 text-[var(--red-700)]"
                    size={18}
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="shrink-0 text-[var(--green-700)]"
                    size={18}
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
              {program.classesCount === 0 ? (
                <p className="mb-0 mt-1 text-[13px] text-ink-muted">
                  No classes are available to evaluate yet. Add classes inside a
                  course to begin delivery setup.
                </p>
              ) : program.classesMissingMentorCount > 0 ||
                program.classesMissingScheduleCount > 0 ? (
                <div className="mt-2 grid gap-2 text-[13px]">
                  <p className="m-0 text-ink-muted">
                    <strong className="font-semibold text-[var(--red-700)]">
                      {program.classesMissingMentorCount} mentor issue
                      {program.classesMissingMentorCount === 1 ? "" : "s"}
                    </strong>
                    <span aria-hidden="true"> · </span>
                    <strong className="font-semibold text-[var(--red-700)]">
                      {program.classesMissingScheduleCount} schedule issue
                      {program.classesMissingScheduleCount === 1 ? "" : "s"}
                    </strong>
                  </p>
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
                            className="inline-flex min-w-0 items-center gap-2 rounded-md border border-[var(--red-200)] bg-[var(--red-50)] px-2.5 py-1.5 font-semibold text-ink transition-colors hover:border-[var(--red-300)] hover:bg-white"
                            to={coordinatorRoutes.class(issue.classId)}
                          >
                            <span className="truncate">{issue.className}</span>
                            <span className="shrink-0 text-[11px] font-medium text-[var(--red-700)]">
                              {issueLabel}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  ) : null}
                  <Link
                    className="w-fit font-bold text-brand-700 hover:underline"
                    to={`${coordinatorRoutes.classes}?programId=${program.id}`}
                  >
                    {readinessIssues.length > visibleReadinessIssues.length
                      ? "View more readiness issues"
                      : "View all program classes"}
                  </Link>
                </div>
              ) : (
                <p className="mb-0 mt-1 text-[13px] text-ink-muted">
                  Every class has a mentor and recurring schedule configured.
                </p>
              )}
            </div>

            <div className="flex min-w-[210px] items-center gap-3 border-line lg:border-l lg:pl-5">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <Calendar size={18} aria-hidden="true" />
              </div>
              <div className="grid gap-0.5 text-[13px]">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
                  Next session
                </span>
                {program.nextSessionDate && program.nextSessionStartTime ? (
                  <strong className="font-semibold text-ink">
                    {formatDate(program.nextSessionDate)} ·{" "}
                    {program.nextSessionStartTime}
                  </strong>
                ) : (
                  <span className="font-medium text-ink-muted">
                    No upcoming session
                  </span>
                )}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3 lg:gap-8">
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

            <div className="lg:col-span-1 space-y-6">
              <aside className="rounded-lg border border-line bg-white/80 px-5 py-5">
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
                      – {program.endDate ? formatDate(program.endDate) : "TBD"}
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
              </aside>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
