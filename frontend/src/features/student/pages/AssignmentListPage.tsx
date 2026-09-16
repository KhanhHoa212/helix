import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  Section,
  StatusBadge,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  Assignment,
  AssignmentStatus,
} from "@/features/assignments/types";
export default function AssignmentListPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<{
    status: AssignmentStatus | "";
    pageNumber: number;
    pageSize: number;
  }>({
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const resource = useApiResource(
    (signal) => assignmentsApi.list(filters, { signal }),
    [filters.status, filters.pageNumber, filters.pageSize],
  );
  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: "Assignment",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>{row.title}</strong>
          <small>
            {row.className} · Due {new Date(row.deadline).toLocaleString()}
          </small>
        </div>
      ),
    },
    { key: "skillAreaName", label: "Skill area" },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "submission",
      label: "Submission",
      render: (row) => (
        <StatusBadge status={row.currentSubmission?.status || "NotSubmitted"} />
      ),
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <Button
          size="sm"
          icon={ArrowRight}
          onClick={() => navigate(`/student/assignments/${row.id}`)}
        >
          Open
        </Button>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="STUDENT"
        title="Assignments"
        description="Open assignments and review your submission status."
      />
      <Section>
        <select
          className={filterControlClassName}
          aria-label="Filter assignments by status"
          value={filters.status}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              status: event.target.value as AssignmentStatus | "",
              pageNumber: 1,
            }))
          }
        >
          <option value="">All statuses</option>
          <option>Published</option>
          <option>PastDue</option>
          <option>Closed</option>
        </select>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <DataTable
              rows={pageItems(resource.data)}
              columns={columns}
              emptyTitle="No assignments found"
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={filters.pageSize}
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
              onPageSizeChange={(pageSize) =>
                setFilters((current) => ({
                  ...current,
                  pageSize,
                  pageNumber: 1,
                }))
              }
            />
          </>
        )}
      </Section>
    </>
  );
}
