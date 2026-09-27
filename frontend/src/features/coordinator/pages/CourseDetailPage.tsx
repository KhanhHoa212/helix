import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState, Section, StatusBadge } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import AcademicContextSwitcher from "@/features/coordinator/components/AcademicContextSwitcher";
import ClassOperationalCard from "@/features/coordinator/components/ClassOperationalCard";
import CourseDeliverySummary from "@/features/coordinator/components/CourseDeliverySummary";
import CourseClassDirectorySkeleton from "@/features/coordinator/components/CourseClassDirectorySkeleton";
import { useWorkspacePagination } from "@/features/coordinator/hooks/useWorkspacePagination";
import { useWorkspaceSection } from "@/features/coordinator/hooks/useWorkspaceSection";
import { WorkspaceBackLink } from "@/features/coordinator/components/AcademicNavigation";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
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

export default function CourseDetailPage() {
  const { courseId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [editingCourse, setEditingCourse] = useState(false);
  const [creatingClass, setCreatingClass] = useState(false);
  const id = Number(courseId);
  const { pageNumber, pageSize, setPageNumber, setPageSize } =
    useWorkspacePagination();
  const resource = useApiResource(
    (signal) => coursesApi.get(id, { signal }),
    [id],
    {
      queryKey: coordinatorQueryKeys.courses.detail(id),
      enabled: Number.isSafeInteger(id) && id > 0,
    },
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
      enabled: Boolean(resource.data),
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
      enabled: Boolean(resource.data),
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

  useWorkspaceSection("classes", Boolean(resource.data));

  if (!Number.isSafeInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid course identifier." }} />;
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const course = resource.data;
  if (!course) return <ErrorState error={{ message: "Course not found." }} />;

  return (
    <>
      {/* ── Page header ──────────────────────────────────────────────── */}
      <div className="-mx-5 -mt-6 mb-6 bg-white sm:-mx-8 sm:-mt-8 px-5 pt-6 sm:px-8 sm:pt-8 pb-1 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border-b border-black/[0.04]">
        <WorkspaceBackLink />
        <Breadcrumbs
          items={[
            { label: "Programs", to: coordinatorRoutes.programs },
            {
              label: course.programName || `Program ${course.programId}`,
              to: coordinatorRoutes.program(course.programId),
            },
            { label: course.name },
          ]}
        />
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[28px] font-black text-brand-950">
                {course.name}
              </h1>
              <StatusBadge status={course.status} />
              <span className="text-[14px] font-bold text-ink-muted">
                {course.level}
              </span>
              {siblingCoursesResource.loading ||
              pageItems(siblingCoursesResource.data).length > 1 ? (
                <>
                  <span
                    className="h-5 w-px bg-black/[0.08]"
                    aria-hidden="true"
                  />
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
                      navigate(coordinatorRoutes.course(nextCourseId), {
                        state: location.state,
                      })
                    }
                  />
                </>
              ) : null}
            </div>
            {course.description ? (
              <p className="mt-2 text-[14.5px] text-ink-muted">
                {course.description}
              </p>
            ) : null}
            <div className="h-4"></div>
          </div>
          {course.status !== "Archived" ? (
            <div className="mt-1 flex shrink-0 items-center gap-2">
              <Button
                variant="secondary"
                icon={Pencil}
                onClick={() => setEditingCourse(true)}
              >
                Edit course
              </Button>
              <Button
                icon={Plus}
                onClick={() => setCreatingClass(true)}
              >
                Create class
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <div>
        <CourseDeliverySummary
          course={course}
          upcomingSessions={pageItems(upcomingSessionsResource.data)}
          upcomingSessionsLoading={upcomingSessionsResource.loading}
          upcomingSessionsError={Boolean(upcomingSessionsResource.error)}
          onUpcomingSessionsRetry={upcomingSessionsResource.reload}
        />

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.65fr)]">
          <div id="classes" className="min-w-0 scroll-mt-28">
            <Section
              title="Classes in this course"
              description="Compare mentor, enrollment, schedule, and upcoming session activity."
            >
              {classesResource.loading ? (
                <CourseClassDirectorySkeleton />
              ) : classesResource.error ? (
                <ErrorState
                  error={classesResource.error}
                  onRetry={classesResource.reload}
                />
              ) : pageItems(classesResource.data).length ? (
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
                  description="Create the first class to configure its mentor, capacity, and weekly schedule."
                  action={
                    course.status !== "Archived" ? (
                      <Button
                        className="mt-4"
                        icon={Plus}
                        onClick={() => setCreatingClass(true)}
                      >
                        Create class
                      </Button>
                    ) : undefined
                  }
                />
              )}
              {!classesResource.loading && !classesResource.error ? (
                <Pagination
                  page={pageNumber}
                  totalPages={pageCount(classesResource.data)}
                  totalCount={classesResource.data?.totalCount}
                  pageSize={pageSize}
                  disabled={classesResource.refreshing}
                  onChange={setPageNumber}
                  onPageSizeChange={setPageSize}
                />
              ) : null}
            </Section>
          </div>

          <section className="rounded-[16px] border border-line bg-[#f9fbfc] p-6 shadow-sm">
            <h2 className="mb-5 text-[15px] font-bold text-ink">
              Course information
            </h2>
            <dl className="grid gap-5 [&_dd]:m-0 [&_dd]:mt-1.5 [&_dd]:break-words [&_dd]:text-sm [&_dd]:leading-relaxed [&_dd]:text-ink [&_dt]:text-[11px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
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
          </section>
        </div>
      </div>
      <CourseEditorDialog
        open={editingCourse}
        course={course}
        programId={course.programId}
        programName={course.programName || `Program ${course.programId}`}
        onClose={() => setEditingCourse(false)}
      />
      <ClassEditorDialog
        open={creatingClass}
        courseId={course.id}
        courseName={course.name}
        onClose={() => setCreatingClass(false)}
      />
    </>
  );
}
