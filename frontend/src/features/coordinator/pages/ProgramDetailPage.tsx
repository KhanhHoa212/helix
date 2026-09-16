import React, { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  Section,
  StatusBadge,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import Pagination from "@/components/common/Pagination";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
export default function ProgramDetailPage() {
  const { programId } = useParams();
  const programIdNumber = Number(programId);
  const navigate = useNavigate();
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const resource = useApiResource(
    (signal) => programsApi.get(programIdNumber, { signal }),
    [programIdNumber],
  );
  const courses = useApiResource(
    (signal) =>
      coursesApi.list(
        { programId: programIdNumber, pageNumber, pageSize },
        { signal },
      ),
    [programIdNumber, pageNumber, pageSize],
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const program = resource.data;
  if (!program)
    return (
      <ErrorState
        error={{ message: "The requested program was not found." }}
        onRetry={resource.reload}
      />
    );
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR · PROGRAM"
        title={program.name}
        description={program.description || "No description provided."}
        actions={
          <Button
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate("/coordinator/programs")}
          >
            Back to programs
          </Button>
        }
        meta={<StatusBadge status={program.status || "Unknown"} />}
      />
      <Section title="Program details">
        <dl className="grid grid-cols-2 gap-4 max-sm:grid-cols-1 [&_dd]:m-0 [&_dd]:text-sm [&_dt]:text-[10px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-wider [&_dt]:text-ink-subtle">
          <div>
            <dt>Start date</dt>
            <dd>{program.startDate || "Not set"}</dd>
          </div>
          <div>
            <dt>End date</dt>
            <dd>{program.endDate || "Not set"}</dd>
          </div>
          <div>
            <dt>Coordinator</dt>
            <dd>{program.coordinatorName || "Not assigned"}</dd>
          </div>
        </dl>
      </Section>
      <Section title="Courses">
        {courses.loading ? (
          <SkeletonState />
        ) : courses.error ? (
          <ErrorState error={courses.error} onRetry={courses.reload} />
        ) : (
          <>
            <DataTable
              rows={pageItems(courses.data)}
              columns={[
                { key: "name", label: "Course" },
                { key: "level", label: "Level" },
                {
                  key: "status",
                  label: "Status",
                  render: (row) => (
                    <StatusBadge status={row.status || "Unknown"} />
                  ),
                },
                { key: "classesCount", label: "Classes" },
              ]}
              emptyTitle="No courses in this program"
            />
            <Pagination
              page={pageNumber}
              totalPages={pageCount(courses.data)}
              totalCount={courses.data?.totalCount}
              pageSize={pageSize}
              onChange={setPageNumber}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPageNumber(1);
              }}
            />
          </>
        )}
      </Section>
    </>
  );
}
