import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  EmptyState,
  PageHeader,
  Section,
  StatusBadge,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import AcademicContextSwitcher from "@/features/coordinator/components/AcademicContextSwitcher";
import ClassOperationalCard from "@/features/coordinator/components/ClassOperationalCard";
import CourseDeliverySummary from "@/features/coordinator/components/CourseDeliverySummary";
import { ClassDirectorySkeleton } from "@/features/coordinator/components/CourseWorkspaceSkeletons";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";

export default function CourseDetailPage() {
  const { courseId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const id = Number(courseId);
  const showingClasses = location.pathname.endsWith("/classes");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const resource = useApiResource(
    (signal) => coursesApi.get(id, { signal }),
    [id],
    { queryKey: coordinatorQueryKeys.courses.detail(id) },
  );
  const classesResource = useApiResource(
    (signal) =>
      classesApi.list({ courseId: id, pageNumber, pageSize }, { signal }),
    [id, pageNumber, pageSize],
    {
      queryKey: coordinatorQueryKeys.classes.list([
        "course",
        id,
        pageNumber,
        pageSize,
      ]),
      enabled: showingClasses,
    },
  );
  const upcomingSessionsResource = useApiResource(
    (signal) =>
      sessionsApi.list(
        {
          courseId: id,
          status: "Upcoming",
          pageNumber: 1,
          pageSize: 3,
        },
        { signal },
      ),
    [id],
    {
      queryKey: coordinatorQueryKeys.courses.sessions(id, ["upcoming", 3]),
      enabled: Number.isInteger(id) && id > 0 && !showingClasses,
    },
  );
  const siblingCoursesResource = useApiResource(
    (signal) =>
      coursesApi.list(
        {
          programId: resource.data?.programId,
          pageNumber: 1,
          pageSize: 100,
        },
        { signal },
      ),
    [resource.data?.programId],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "switcher",
        resource.data?.programId || 0,
      ]),
      enabled: Boolean(resource.data?.programId),
    },
  );

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid course identifier." }} />;
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const course = resource.data;
  if (!course) return <ErrorState error={{ message: "Course not found." }} />;
  const previewClasses = course.classes.slice(0, 4);

  return (
    <>
      <PageHeader
        eyebrow="COURSE"
        title={course.name}
        description={course.description || undefined}
        breadcrumbs={
          <CoordinatorBreadcrumbs
            items={[
              { label: "Programs", to: coordinatorRoutes.programs },
              {
                label: course.programName || `Program ${course.programId}`,
                to: coordinatorRoutes.program(course.programId),
              },
              { label: course.name },
            ]}
          />
        }
        meta={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <StatusBadge status={course.status} />
            <span className="text-xs font-semibold text-ink-muted">
              {course.level}
            </span>
            {siblingCoursesResource.loading ||
            pageItems(siblingCoursesResource.data).length > 1 ? (
              <>
                <span className="h-4 w-px bg-line" aria-hidden="true" />
                <AcademicContextSwitcher
                  ancestors={[]}
                  label="course"
                  currentLabel={course.name}
                  value={course.id}
                  options={pageItems(siblingCoursesResource.data).map(
                    (item) => ({
                      id: item.id,
                      label: item.name,
                    }),
                  )}
                  loading={siblingCoursesResource.loading}
                  variant="compact"
                  onChange={(nextCourseId) =>
                    navigate(
                      showingClasses
                        ? coordinatorRoutes.courseClasses(nextCourseId)
                        : coordinatorRoutes.course(nextCourseId),
                    )
                  }
                />
              </>
            ) : null}
          </div>
        }
        actions={
          course.status !== "Archived" ? (
            <>
              <Button
                variant="secondary"
                icon={Pencil}
                onClick={() =>
                  navigate(
                    `${coordinatorRoutes.courses}?edit=${course.id}&returnTo=${encodeURIComponent(location.pathname)}`,
                  )
                }
              >
                Edit course
              </Button>
              <Button
                icon={Plus}
                onClick={() =>
                  navigate(
                    `${coordinatorRoutes.classes}?courseId=${course.id}&create=1&returnTo=${encodeURIComponent(coordinatorRoutes.courseClasses(course.id))}`,
                  )
                }
              >
                Create class
              </Button>
            </>
          ) : undefined
        }
      />
      <WorkspaceTabs
        label="Course workspace"
        showLabel={false}
        items={[
          {
            label: "Overview",
            to: coordinatorRoutes.course(course.id),
            end: true,
          },
          {
            label: `Classes ${course.classesCount}`,
            to: coordinatorRoutes.courseClasses(course.id),
          },
        ]}
      />

      {showingClasses ? (
        <Section
          title={`Classes in ${course.name}`}
          description="Compare mentor, enrollment, schedule, and upcoming session activity."
        >
          {classesResource.loading ? (
            <ClassDirectorySkeleton />
          ) : classesResource.error ? (
            <ErrorState
              error={classesResource.error}
              onRetry={classesResource.reload}
            />
          ) : (
            <>
              {pageItems(classesResource.data).length ? (
                <div className="divide-y divide-line">
                  {pageItems(classesResource.data).map((classItem) => (
                    <ClassOperationalCard
                      key={classItem.id}
                      classItem={classItem}
                      to={coordinatorRoutes.class(classItem.id)}
                      mentorTo={coordinatorRoutes.classMentor(classItem.id)}
                      scheduleTo={coordinatorRoutes.classSchedule(classItem.id)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No classes in this course"
                  description="Create a class to configure its mentor and schedule."
                />
              )}
              <Pagination
                page={pageNumber}
                totalPages={pageCount(classesResource.data)}
                totalCount={classesResource.data?.totalCount}
                pageSize={pageSize}
                onChange={setPageNumber}
                onPageSizeChange={(nextPageSize) => {
                  setPageSize(nextPageSize);
                  setPageNumber(1);
                }}
              />
            </>
          )}
        </Section>
      ) : (
        <div>
          <CourseDeliverySummary
            course={course}
            upcomingSessions={pageItems(upcomingSessionsResource.data)}
            upcomingSessionsLoading={upcomingSessionsResource.loading}
            upcomingSessionsError={Boolean(upcomingSessionsResource.error)}
            onUpcomingSessionsRetry={upcomingSessionsResource.reload}
          />

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.65fr)]">
            <Section
              title="Classes in this course"
              description={
                course.classesCount > previewClasses.length
                  ? `Showing ${previewClasses.length} of ${course.classesCount} classes.`
                  : "Mentor, enrollment, schedule, and upcoming session context."
              }
              actions={
                course.classesCount ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      navigate(coordinatorRoutes.courseClasses(course.id))
                    }
                  >
                    View all
                  </Button>
                ) : undefined
              }
            >
              {previewClasses.length ? (
                <div className="divide-y divide-line">
                  {previewClasses.map((classItem) => (
                    <ClassOperationalCard
                      key={classItem.id}
                      classItem={classItem}
                      to={coordinatorRoutes.class(classItem.id)}
                      mentorTo={coordinatorRoutes.classMentor(classItem.id)}
                      scheduleTo={coordinatorRoutes.classSchedule(classItem.id)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No classes in this course"
                  description="Create the first class to configure its mentor, capacity, and weekly schedule."
                  action={
                    course.status !== "Archived" ? (
                      <Button
                        className="mt-4"
                        icon={Plus}
                        onClick={() =>
                          navigate(
                            `${coordinatorRoutes.classes}?courseId=${course.id}&create=1&returnTo=${encodeURIComponent(location.pathname)}`,
                          )
                        }
                      >
                        Create class
                      </Button>
                    ) : undefined
                  }
                />
              )}
            </Section>

            <Section title="Course information">
              <dl className="grid gap-5 [&_dd]:m-0 [&_dd]:mt-1.5 [&_dd]:break-words [&_dd]:text-sm [&_dd]:leading-relaxed [&_dd]:text-ink [&_dt]:text-xs [&_dt]:font-semibold [&_dt]:text-ink-subtle">
                <div>
                  <dt>Program</dt>
                  <dd>
                    <Link
                      className="font-bold text-brand-700 hover:underline"
                      to={coordinatorRoutes.program(course.programId)}
                    >
                      {course.programName || `Program ${course.programId}`}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt>Level</dt>
                  <dd className="font-semibold">{course.level}</dd>
                </div>
                <div>
                  <dt>Learning goal</dt>
                  <dd>{course.goal || "Not set"}</dd>
                </div>
              </dl>
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
