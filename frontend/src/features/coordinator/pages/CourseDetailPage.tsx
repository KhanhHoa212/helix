import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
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
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import AcademicHierarchySummary from "@/features/coordinator/components/AcademicHierarchySummary";
import AcademicContextSwitcher from "@/features/coordinator/components/AcademicContextSwitcher";
import ClassOperationalCard from "@/features/coordinator/components/ClassOperationalCard";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import { EnrollmentMeter, MentorIdentity } from "@/features/coordinator/components/ClassDirectoryCells";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type { ClassRecord } from "@/features/coordinator/types";
import { pageCount, pageItems, useApiResource } from "@/shared/hooks/useApiResource";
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
    (signal) => classesApi.list({ courseId: id, pageNumber, pageSize }, { signal }),
    [id, pageNumber, pageSize],
    {
      queryKey: coordinatorQueryKeys.classes.list(["course", id, pageNumber, pageSize]),
      enabled: showingClasses,
    },
  );
  const programContext = useApiResource(
    (signal) => programsApi.get(resource.data?.programId || 0, { signal }),
    [resource.data?.programId],
    {
      queryKey: coordinatorQueryKeys.programs.detail(
        resource.data?.programId || 0,
      ),
      enabled: Boolean(resource.data?.programId),
    },
  );

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid course identifier." }} />;
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const course = resource.data;
  if (!course) return <ErrorState error={{ message: "Course not found." }} />;
  const activeEnrollmentsCount = course.classes.reduce(
    (total, classItem) => total + classItem.activeEnrollmentsCount,
    0,
  );
  const assignedMentorsCount = course.classes.filter(
    (classItem) => Boolean(classItem.mentorId),
  ).length;
  const sessionsCount = course.classes.reduce(
    (total, classItem) => total + classItem.sessionsCount,
    0,
  );
  const upcomingSessionsCount = course.classes.reduce(
    (total, classItem) => total + classItem.upcomingSessionsCount,
    0,
  );
  const previewClasses = course.classes.slice(0, 4);

  const columns: DataTableColumn<ClassRecord>[] = [
    {
      key: "name",
      label: "Class",
      render: (item) => (
        <Link
          className="text-[13px] font-bold text-ink hover:text-brand-700 hover:underline"
          to={coordinatorRoutes.class(item.id)}
        >
          {item.name}
        </Link>
      ),
    },
    { key: "mentorName", label: "Mentor", render: (item) => <MentorIdentity name={item.mentorName} /> },
    {
      key: "capacity",
      label: "Enrollment",
      render: (item) => <EnrollmentMeter enrolled={item.activeEnrollmentsCount} capacity={item.capacity} />,
    },
    { key: "status", label: "Status", render: (item) => <StatusBadge status={item.status} /> },
  ];

  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR · COURSE"
        title={course.name}
        description={course.description || course.goal || "No description provided."}
        breadcrumbs={
          <CoordinatorBreadcrumbs
            items={[
              { label: "Programs", to: coordinatorRoutes.programs },
              { label: course.programName || `Program ${course.programId}`, to: coordinatorRoutes.program(course.programId) },
              { label: course.name },
            ]}
          />
        }
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={course.status} />
            <span className="text-xs font-semibold text-ink-muted">{course.level}</span>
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
      <AcademicContextSwitcher
        ancestors={[
          {
            label: course.programName || `Program ${course.programId}`,
            to: coordinatorRoutes.program(course.programId),
          },
        ]}
        label="course"
        currentLabel={course.name}
        value={course.id}
        options={(programContext.data?.courses || []).map((item) => ({
          id: item.id,
          label: item.name,
        }))}
        loading={programContext.loading}
        onChange={(nextCourseId) =>
          navigate(
            showingClasses
              ? coordinatorRoutes.courseClasses(nextCourseId)
              : coordinatorRoutes.course(nextCourseId),
          )
        }
      />
      <WorkspaceTabs
        label="Course workspace"
        items={[
          { label: "Overview", to: coordinatorRoutes.course(course.id), end: true },
          { label: "Classes", to: coordinatorRoutes.courseClasses(course.id) },
        ]}
      />

      {showingClasses ? (
        <Section title={`Classes in ${course.name}`} description="Classes delivered under this course.">
          {classesResource.loading ? (
            <SkeletonState />
          ) : classesResource.error ? (
            <ErrorState error={classesResource.error} onRetry={classesResource.reload} />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={pageItems(classesResource.data)}
                emptyTitle="No classes in this course"
                emptyText="Create a class to configure its mentor and schedule."
              />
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
          <Section
            title="Delivery structure"
            description="An operational summary of the classes delivered under this course."
          >
            <AcademicHierarchySummary
              items={[
                {
                  label: "Classes",
                  value: course.classes.length,
                  note: "Open this course's class directory",
                  to: coordinatorRoutes.courseClasses(course.id),
                },
                {
                  label: "Active enrollments",
                  value: activeEnrollmentsCount,
                  note: "Enrollment seats across these classes",
                  to: `${coordinatorRoutes.classes}?courseId=${course.id}`,
                },
                {
                  label: "Mentors assigned",
                  value: `${assignedMentorsCount}/${course.classes.length}`,
                  note: "Classes with a mentor assigned",
                  to: coordinatorRoutes.courseClasses(course.id),
                },
                {
                  label: "Upcoming sessions",
                  value: upcomingSessionsCount,
                  note: `${sessionsCount} total sessions across classes`,
                },
              ]}
            />
          </Section>

          <Section title="Course details">
            <dl className="grid grid-cols-3 gap-x-8 gap-y-6 max-md:grid-cols-2 max-sm:grid-cols-1 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:break-words [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-ink [&_dt]:text-[10px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
              <div><dt>Program</dt><dd><Link className="text-brand-700 hover:underline" to={coordinatorRoutes.program(course.programId)}>{course.programName || `Program ${course.programId}`}</Link></dd></div>
              <div><dt>Level</dt><dd>{course.level}</dd></div>
              <div><dt>Status</dt><dd><StatusBadge status={course.status} /></dd></div>
              <div className="col-span-3 max-md:col-span-2 max-sm:col-span-1"><dt>Learning goal</dt><dd>{course.goal || "Not set"}</dd></div>
            </dl>
          </Section>

          <Section
            title="Classes in this course"
            description={
              course.classes.length > previewClasses.length
                ? `Showing ${previewClasses.length} of ${course.classes.length} classes.`
                : "Mentor, enrollment, and schedule readiness for each class."
            }
            actions={
              course.classes.length ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(coordinatorRoutes.courseClasses(course.id))}
                >
                  View all
                </Button>
              ) : undefined
            }
          >
            {previewClasses.length ? (
              <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
                {previewClasses.map((classItem) => (
                  <ClassOperationalCard
                    key={classItem.id}
                    classItem={classItem}
                    to={coordinatorRoutes.class(classItem.id)}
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
        </div>
      )}
    </>
  );
}
