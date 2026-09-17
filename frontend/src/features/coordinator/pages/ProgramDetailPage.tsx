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
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import CoordinatorBreadcrumbs from "@/features/coordinator/components/CoordinatorBreadcrumbs";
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

  const columns: DataTableColumn<Course>[] = [
    {
      key: "name",
      label: "Course",
      render: (course) => (
        <div className="grid gap-1">
          <Link
            className="text-[13px] font-bold text-ink hover:text-brand-700 hover:underline"
            to={coordinatorRoutes.course(course.id)}
          >
            {course.name}
          </Link>
          <small className="text-ink-subtle">{course.goal || "No learning goal"}</small>
        </div>
      ),
    },
    { key: "level", label: "Level" },
    { key: "classesCount", label: "Classes" },
    { key: "status", label: "Status", render: (course) => <StatusBadge status={course.status} /> },
  ];

  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR · PROGRAM"
        title={program.name}
        description={program.description || "No description provided."}
        breadcrumbs={
          <CoordinatorBreadcrumbs
            items={[
              { label: "Programs", to: coordinatorRoutes.programs },
              { label: program.name },
            ]}
          />
        }
        meta={<StatusBadge status={program.status} />}
        actions={
          program.status !== "Archived" ? (
            <>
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
            </>
          ) : undefined
        }
      />
      <WorkspaceTabs
        label="Program workspace"
        items={[
          { label: "Overview", to: coordinatorRoutes.program(program.id), end: true },
          { label: "Courses", to: coordinatorRoutes.programCourses(program.id) },
        ]}
      />

      {showingCourses ? (
        <Section title="Courses" description="Courses that belong to this program.">
          {coursesResource.loading ? (
            <SkeletonState />
          ) : coursesResource.error ? (
            <ErrorState error={coursesResource.error} onRetry={coursesResource.reload} />
          ) : (
            <>
              <DataTable
                rows={pageItems(coursesResource.data)}
                columns={columns}
                emptyTitle="No courses in this program"
                emptyText="Create a course to continue building the academic structure."
              />
              <Pagination
                page={pageNumber}
                totalPages={pageCount(coursesResource.data)}
                totalCount={coursesResource.data?.totalCount}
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
          <Section title="Program details">
            <dl className="grid grid-cols-2 gap-x-8 gap-y-6 max-sm:grid-cols-1 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-ink [&_dt]:text-[10px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
              <div><dt>Start date</dt><dd>{program.startDate || "Not set"}</dd></div>
              <div><dt>End date</dt><dd>{program.endDate || "Not set"}</dd></div>
              <div><dt>Coordinator</dt><dd>{program.coordinatorName || "Shared coordinator access"}</dd></div>
              <div><dt>Hope School reference</dt><dd>{program.hopeSchoolLink || "Not set"}</dd></div>
            </dl>
          </Section>
          <Section title="Academic structure">
            <div className="grid gap-4">
              <div>
                <div className="text-3xl font-extrabold text-brand-900">{program.courses.length}</div>
                <div className="text-sm text-ink-muted">Courses currently in this program</div>
              </div>
              <Button variant="secondary" onClick={() => navigate(coordinatorRoutes.programCourses(program.id))}>
                View courses
              </Button>
            </div>
          </Section>
        </div>
      )}
    </>
  );
}
