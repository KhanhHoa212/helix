import { useState } from "react";
import { Award, Clock3, FileCheck, GraduationCap, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  StatusBadge,
  filterControlClassName,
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
        eyebrow="STUDENT · ACADEMIC RECORD"
        title="Grades & performance"
        description="Review your assignment grades and mentor feedback. Official scores appear after they are returned."
      />
      <div
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        aria-label="Grade summary"
        aria-live="polite"
      >
        {[
          { label: "All assignments", value: counts?.all, icon: GraduationCap, key: "all" },
          { label: "Grade returned", value: counts?.graded, icon: Award, key: "graded" },
          { label: "Awaiting grade", value: counts?.submitted, icon: Clock3, key: "submitted" },
          { label: "Not submitted", value: counts?.pending, icon: FileCheck, key: "pending" },
        ].map(({ label, value, icon: Icon, key }) => (
          <button
            type="button"
            key={label}
            onClick={() => {
              setState(key as typeof state);
              setPageNumber(1);
            }}
            className={`flex items-center gap-3 rounded-xl border p-3 shadow-xs sm:p-4 text-left transition cursor-pointer ${
              state === key
                ? "border-brand-600 bg-brand-50/60 ring-2 ring-brand-500/20"
                : "border-line bg-white hover:border-brand-200 hover:bg-slate-50/50"
            }`}
          >
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg transition-colors ${
                state === key
                  ? "bg-brand-600 text-white"
                  : "bg-brand-50 text-brand-700"
              }`}
            >
              <Icon size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-ink-muted">
                {label}
              </span>
              <p className="text-xl font-extrabold text-ink">{value ?? "—"}</p>
            </div>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search
            size={16}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle"
          />
          <input
            className={filterControlClassName}
            style={{ paddingLeft: "34px" }}
            aria-label="Search assignments"
            placeholder="Search assignments, classes, skills…"
            maxLength={200}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPageNumber(1);
            }}
          />
        </div>
        <select
          className={filterControlClassName}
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
