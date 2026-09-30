import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type {
  Assignment,
  AssignmentListParams,
} from "@/features/assignments/types";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { formatDateTime } from "@/shared/utils/date";

export default function StudentGradesPage() {
  const navigate = useNavigate();
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState("");
  const [state, setState] =
    useState<NonNullable<AssignmentListParams["submissionState"]>>("all");
  const resource = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { pageNumber, pageSize, search, submissionState: state },
        { signal },
      ),
    [pageNumber, pageSize, search, state],
  );
  const pages = pageCount(resource.data);
  if (resource.data && pageNumber > pages) setPageNumber(pages);
  const counts = resource.data?.counts;
  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: "Assignment",
      render: (row) => (
        <div>
          <strong>{row.title}</strong>
          <p className="text-sm text-ink-muted">
            {row.className} · {formatDateTime(row.deadline)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => (
        <StatusBadge status={row.currentSubmission?.status ?? "NotSubmitted"} />
      ),
    },
    {
      key: "score",
      label: "Official grade",
      render: (row) =>
        row.currentSubmission?.status === "Returned" &&
        row.currentSubmission.currentGrade
          ? `${row.currentSubmission.currentGrade.score}/${row.maxScore}`
          : "Not released",
    },
    {
      key: "feedback",
      label: "Feedback",
      render: (row) => (
        <p className="max-w-xs truncate">
          {row.currentSubmission?.currentGrade?.feedback ?? "—"}
        </p>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <Button
          variant="secondary"
          onClick={() =>
            navigate(
              row.currentSubmission?.status === "Returned"
                ? `/student/grades/${row.id}`
                : `/student/assignments/${row.id}`,
            )
          }
        >
          {row.currentSubmission?.status === "Returned"
            ? "View grade and feedback"
            : "View assignment"}
        </Button>
      ),
    },
  ];
  return (
    <main className="space-y-6">
      <PageHeader
        title="Grades and feedback"
        description="Official grades are visible only after the teacher returns them."
      />
      <div className="flex flex-wrap gap-4 text-sm" aria-live="polite">
        <span>All: {counts?.all ?? "—"}</span>
        <span>Grade returned: {counts?.graded ?? "—"}</span>
        <span>Submitted / awaiting grade: {counts?.submitted ?? "—"}</span>
        <span>Not submitted: {counts?.pending ?? "—"}</span>
      </div>
      <div className="flex flex-wrap gap-3">
        <input
          className="rounded-xl border border-line p-3"
          aria-label="Search assignments"
          placeholder="Search assignments, classes, skills…"
          maxLength={200}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPageNumber(1);
          }}
        />
        <select
          className="rounded-xl border border-line p-3"
          aria-label="Filter assignment status"
          value={state}
          onChange={(e) => {
            setState(e.target.value as typeof state);
            setPageNumber(1);
          }}
        >
          <option value="all">All</option>
          <option value="graded">Grade returned</option>
          <option value="submitted">Submitted / awaiting grade</option>
          <option value="pending">Not submitted</option>
        </select>
      </div>
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          <DataTable
            rows={pageItems(resource.data)}
            columns={columns}
            emptyTitle="No matching assignments"
          />
          <Pagination
            page={pageNumber}
            totalPages={pages}
            totalCount={resource.data?.totalCount}
            pageSize={pageSize}
            onChange={setPageNumber}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPageNumber(1);
            }}
          />
        </>
      )}
    </main>
  );
}
