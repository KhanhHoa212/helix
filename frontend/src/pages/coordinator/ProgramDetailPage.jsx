import React, { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  Section,
  StatusBadge,
} from "../../components/UI";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { programsApi } from "../../features/coordinator/api/programsApi";
import { coursesApi } from "../../features/coordinator/api/coursesApi";
import Pagination from "../../components/Pagination";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "../../shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "../../shared/constants/pagination";
export default function ProgramDetailPage() {
  const { programId } = useParams();
  const navigate = useNavigate();
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const resource = useApiResource(
    (signal) => programsApi.get(programId, { signal }),
    [programId],
  );
  const courses = useApiResource(
    (signal) =>
      coursesApi.list({ programId, pageNumber, pageSize }, { signal }),
    [programId, pageNumber, pageSize],
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const program = resource.data;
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
        <dl className="detail-grid">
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
