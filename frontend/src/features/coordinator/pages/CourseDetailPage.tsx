import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  Section,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
import WorkspaceTabs from "@/features/coordinator/components/WorkspaceTabs";
import { EnrollmentMeter, MentorIdentity } from "@/features/coordinator/components/ClassDirectoryCells";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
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

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState error={{ message: "Invalid course identifier." }} />;
  }
  if (resource.loading) return <SkeletonState />;
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const course = resource.data;
  if (!course) return <ErrorState error={{ message: "Course not found." }} />;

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
      <WorkspaceTabs
        label="Course workspace"
        items={[
          { label: "Overview", to: coordinatorRoutes.course(course.id), end: true },
          { label: "Classes", to: coordinatorRoutes.courseClasses(course.id) },
        ]}
      />

      {showingClasses ? (
        <Section title="Classes" description="Classes delivered under this course.">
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
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] gap-6 max-lg:grid-cols-1">
          <Section title="Course details">
            <dl className="grid grid-cols-2 gap-x-8 gap-y-6 max-sm:grid-cols-1 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-ink [&_dt]:text-[10px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
              <div><dt>Program</dt><dd><Link className="text-brand-700 hover:underline" to={coordinatorRoutes.program(course.programId)}>{course.programName || `Program ${course.programId}`}</Link></dd></div>
              <div><dt>Level</dt><dd>{course.level}</dd></div>
              <div className="col-span-2 max-sm:col-span-1"><dt>Learning goal</dt><dd>{course.goal || "Not set"}</dd></div>
            </dl>
          </Section>
          <Section title="Delivery structure">
            <div className="grid gap-4">
              <div>
                <div className="text-3xl font-extrabold text-brand-900">{course.classes.length}</div>
                <div className="text-sm text-ink-muted">Classes currently in this course</div>
              </div>
              <Button variant="secondary" onClick={() => navigate(coordinatorRoutes.courseClasses(course.id))}>
                View classes
              </Button>
            </div>
          </Section>
        </div>
      )}
    </>
  );
}
