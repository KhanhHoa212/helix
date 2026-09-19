import { useState } from "react";
import { AlertTriangle, Calendar, HelpCircle, Pencil, Plus } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Section,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import AcademicHierarchySummary from "@/features/coordinator/components/AcademicHierarchySummary";
import AcademicStructureExplorer from "@/features/coordinator/components/AcademicStructureExplorer";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type { Course } from "@/features/coordinator/types";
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
      queryKey: coordinatorQueryKeys.courses.list(["program", id, pageNumber, pageSize]),
      enabled: showingCourses,
    },
  );

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid program identifier." }} />;
  }
  if (programResource.loading) return <SkeletonState />;
  if (programResource.error) {
    return <ErrorState error={programResource.error} onRetry={programResource.reload} />;
  }
  const program = programResource.data;
  if (!program) return <ErrorState error={{ message: "Program not found." }} />;
  const previewCourses = program.courses.slice(0, 5);

  const columns: DataTableColumn<Course>[] = [
    {
      key: "name",
      label: "Course",
      render: (course) => (
        <div className="flex items-center gap-4 py-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-muted text-brand-700">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 19.5v-15A2.5 2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
          </div>
          <div className="grid min-w-0 gap-0.5">
            <Link
              className="truncate text-[15px] font-extrabold text-ink hover:text-brand-700 hover:underline"
              to={coordinatorRoutes.course(course.id)}
            >
              {course.name}
            </Link>
            <span className="truncate text-[13px] font-medium text-ink-subtle">
              {course.level}
              {course.goal ? ` · ${course.goal}` : ""}
            </span>
          </div>
        </div>
      ),
    },
    { key: "classesCount", label: "Classes" },
    {
      key: "status",
      label: "Status",
      render: (course) => <StatusBadge status={course.status} variant="dot" />,
    },
  ];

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
              <h1 className="text-2xl font-extrabold text-ink">{program.name}</h1>
              <StatusBadge status={program.status} />
            </div>
            {program.description ? (
              <p className="mt-1.5 text-sm font-medium text-ink-muted">{program.description}</p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-ink-subtle">
              <span className="flex items-center gap-2">
                <span className="text-ink font-semibold">{program.courses.length}</span> Courses
              </span>
              <span className="flex items-center gap-2">
                <span className="text-ink font-semibold">{program.classesCount}</span> Classes
              </span>
              <span className="flex items-center gap-2">
                <span className="text-ink font-semibold">{program.activeEnrollmentsCount}{program.totalCapacity > 0 ? `/${program.totalCapacity}` : ''}</span> Enrolled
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
            { label: "Overview", to: coordinatorRoutes.program(program.id), end: true },
            { label: "Courses", to: coordinatorRoutes.programCourses(program.id) },
          ]}
        />
      </div>


      {showingCourses ? (
        coursesResource.loading ? (
          <SkeletonState />
        ) : coursesResource.error ? (
          <ErrorState error={coursesResource.error} onRetry={coursesResource.reload} />
        ) : (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-md border border-line bg-white shadow-xs">
              <DataTable
                rows={pageItems(coursesResource.data)}
                columns={columns}
                emptyTitle="No courses in this program"
                emptyText="Create a course to continue building the academic structure."
              />
            </div>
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
          <AcademicHierarchySummary
            variant="cards"
            items={[
              {
                label: "Courses",
                value: program.courses.length,
                to: coordinatorRoutes.programCourses(program.id),
              },
              {
                label: "Classes",
                value: program.classesCount,
                to: `${coordinatorRoutes.classes}?programId=${program.id}`,
              },
              {
                label: "Active enrollments",
                value: program.activeEnrollmentsCount,
              },
              {
                label: "Upcoming sessions",
                value: program.upcomingSessionsCount,
              },
            ]}
          />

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
                      onClick={() => navigate(coordinatorRoutes.programCourses(program.id))}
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
              {(program.classesMissingMentorCount > 0 || program.classesMissingScheduleCount > 0) ? (
                <Section title="Needs Attention" className="border-red-200 bg-[#fff5f5]">
                  <ul className="list-inside list-disc space-y-1 text-[13px] font-medium text-red-900">
                    {program.classesMissingMentorCount > 0 && (
                      <li>{program.classesMissingMentorCount} {program.classesMissingMentorCount === 1 ? "class needs a mentor" : "classes need mentors"}</li>
                    )}
                    {program.classesMissingScheduleCount > 0 && (
                      <li>{program.classesMissingScheduleCount} {program.classesMissingScheduleCount === 1 ? "class needs a schedule" : "classes need schedules"}</li>
                    )}
                  </ul>
                </Section>
              ) : null}

              {program.nextSessionDate && program.nextSessionStartTime ? (
                <Section title="Next Activity">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <Calendar size={20} />
                    </div>
                    <div className="text-[13px]">
                      <div className="font-extrabold text-ink">{formatDate(program.nextSessionDate)}</div>
                      <div className="text-ink-subtle font-medium mt-0.5">{program.nextSessionStartTime}</div>
                    </div>
                  </div>
                </Section>
              ) : null}

              <Section title="Program details">
                <dl className="grid gap-y-4 [&_dd]:m-0 [&_dd]:mt-0.5 [&_dd]:break-words [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-ink [&_dt]:text-[11px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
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
              </Section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
