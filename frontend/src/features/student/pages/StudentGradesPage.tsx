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
      {/* Modern Hero Header */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_16px_rgb(6,43,74,0.05)]">
        {/* Decorative left accent stripe */}
        <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-purple-500 via-brand-500 to-brand-700 rounded-l-2xl" />

        {/* Subtle radial texture background */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(243_232_255_/_0.6)_0%,_transparent_65%)] pointer-events-none" />

        <div className="relative flex flex-col gap-4 px-6 py-5 sm:px-7 sm:py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-purple-700">
              STUDENT · ACADEMIC PERFORMANCE
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.75rem]">
              Grades & Performance Record
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-2xl">
              Review your official grades, returned scores, and personalized mentor evaluations. Official scores appear after submissions are reviewed and returned.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="light"
              size="sm"
              onClick={() => navigate("/student/assignments")}
            >
              View all assignments
            </Button>
          </div>
        </div>
      </div>

      {/* 4 Bento Filter Cards */}
      <div
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        aria-label="Grade summary"
        aria-live="polite"
      >
        {[
          {
            label: "All assignments",
            value: counts?.all,
            icon: GraduationCap,
            key: "all",
            badge: "All items",
            badgeColor: "bg-slate-100 text-slate-700 border-slate-200",
            iconColor: "bg-slate-100 text-slate-700",
          },
          {
            label: "Grade returned",
            value: counts?.graded,
            icon: Award,
            key: "graded",
            badge: "Graded",
            badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
            iconColor: "bg-emerald-50 text-emerald-700",
          },
          {
            label: "Awaiting grade",
            value: counts?.submitted,
            icon: Clock3,
            key: "submitted",
            badge: "In review",
            badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
            iconColor: "bg-amber-50 text-amber-700",
          },
          {
            label: "Not submitted",
            value: counts?.pending,
            icon: FileCheck,
            key: "pending",
            badge: "To do",
            badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
            iconColor: "bg-rose-50 text-rose-700",
          },
        ].map(({ label, value, icon: Icon, key, badge, badgeColor, iconColor }) => {
          const isActive = state === key;
          return (
            <button
              type="button"
              key={label}
              onClick={() => {
                setState(key as typeof state);
                setPageNumber(1);
              }}
              className={`group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] text-left transition-all duration-200 hover:-translate-y-0.5 cursor-pointer ${
                isActive
                  ? "border-brand-500 bg-brand-50/40 ring-2 ring-brand-500/20 shadow-md"
                  : "border-slate-200/80 bg-white hover:border-brand-300 hover:shadow-md"
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-slate-900/5 transition-colors ${
                      isActive ? "bg-brand-600 text-white" : iconColor
                    }`}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {label}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badgeColor}`}
                >
                  {badge}
                </span>
              </div>

              <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {value ?? "—"}
              </strong>

              <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                <p className="font-medium text-slate-600">
                  {isActive ? "Filtered view active" : "Click to filter"}
                </p>
              </div>

              <span
                className={`absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl transition-colors ${
                  isActive
                    ? "bg-brand-600"
                    : "bg-slate-100 group-hover:bg-brand-400"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Search and Filters Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search
            size={16}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            className={`${filterControlClassName} rounded-xl border-slate-200 bg-white/90 shadow-2xs focus:bg-white focus:ring-2 focus:ring-brand-100`}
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
          className={`${filterControlClassName} rounded-xl border-slate-200 bg-white/90 shadow-2xs focus:bg-white focus:ring-2 focus:ring-brand-100`}
          aria-label="Filter assignment status"
          value={state}
          onChange={(e) => {
            setState(e.target.value as typeof state);
            setPageNumber(1);
          }}
        >
          <option value="all">All statuses</option>
          <option value="graded">Grade returned</option>
          <option value="submitted">Submitted / awaiting grade</option>
          <option value="pending">Not submitted</option>
        </select>
      </div>

      {/* Data Table */}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
            <DataTable
              rows={pageItems(resource.data)}
              columns={columns}
              emptyTitle="No matching assignments"
            />
          </div>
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
        </div>
      )}
    </main>
  );
}
