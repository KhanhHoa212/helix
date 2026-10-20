import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  RefreshCw,
  FileSpreadsheet,
  ArrowRight,
  Plus,
  User,
  Eye,
  FileCheck2,
} from "lucide-react";
import {
  Button,
  DataTable,
  EmptyState,
  SearchField,
  buttonClassName,
} from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import ImportBatchStatusBadge from "@/features/student-imports/components/ImportBatchStatusBadge";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";
import type { ImportBatchStatus } from "@/features/student-imports/types";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime, fromNow } from "@/shared/utils/date";

const statusFilterItems = [
  { value: "all", label: "All imports" },
  { value: "Pending", label: "Pending" },
  { value: "Approved", label: "Approved" },
  { value: "Rejected", label: "Rejected" },
  { value: "Cancelled", label: "Cancelled" },
];

export default function ImportBatchListView({
  basePath,
  review = false,
}: {
  basePath: string;
  review?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  const page = Number(params.get("page"));
  const pageNumber =
    Number.isSafeInteger(page) && page > 0 && page <= 2147483647 ? page : 1;
  const requestedSize = Number(params.get("pageSize"));
  const pageSize =
    PAGE_SIZE_OPTIONS.find((size) => size === requestedSize) ??
    DEFAULT_PAGE_SIZE;

  const defaultStatus = review ? "Pending" : "all";
  const rawStatus = params.get("status");
  const activeStatus = rawStatus
    ? (statusFilterItems.find(
        (s) => s.value.toLowerCase() === rawStatus.toLowerCase(),
      )?.value ?? defaultStatus)
    : defaultStatus;
  const searchTerm = params.get("search") ?? "";

  const query = useImportBatches({
    pageNumber,
    pageSize,
    status:
      activeStatus === "all" ? undefined : (activeStatus as ImportBatchStatus),
    searchTerm: searchTerm.trim() || undefined,
  });

  function changeParam(key: string, value: string, resetPage = true) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value && !(key === "status" && !review && value === "all")) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
        if (resetPage) next.delete("page");
        return next;
      },
      { replace: true },
    );
  }

  const hasActiveFilters = Boolean(
    searchTerm || activeStatus !== defaultStatus,
  );

  return (
    <div className="grid gap-6">
      {/* ─── Page Header (Standard Coordinator / Portal layout) ─── */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-1">
        <div>
          <h1 className="text-[24px] font-extrabold text-brand-950">
            {review ? "Review Student Imports" : "Student Import History"}
          </h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            {review
              ? "Review submitted candidate batches from Hope School. Approve to create student accounts and enable subsequent class enrollment."
              : "Track and monitor the status of student lists submitted for approval. View feedback and accounts created."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!review && (
            <Link
              to="/hope-school-rep/import"
              className={buttonClassName({ variant: "primary" })}
            >
              <Plus size={16} />
              <span>Import students</span>
            </Link>
          )}
          <Button
            variant="secondary"
            icon={RefreshCw}
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>

      {/* ─── Filter & Search Bar (Matches ProgramsPage & CoursesPage) ─── */}
      <div className="flex flex-col gap-4 rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] sm:flex-row sm:items-center sm:justify-between">
        <StatusFilterTabs
          items={statusFilterItems.map((item) => ({
            ...item,
            count:
              item.value === activeStatus && query.data
                ? query.data.totalCount
                : undefined,
          }))}
          value={activeStatus}
          onChange={(val) => changeParam("status", val)}
        />
        <div className="w-full sm:max-w-[320px]">
          <SearchField
            value={searchTerm}
            onChange={(val) => changeParam("search", val)}
            placeholder="Search by file name or submitter…"
          />
        </div>
      </div>

      {/* ─── Main Content ─── */}
      {query.isPending ? (
        <LoadingState label="Loading student imports…" />
      ) : query.isError ? (
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          {query.data.items.length === 0 ? (
            <EmptyState
              title={
                hasActiveFilters
                  ? "No matching import batches found"
                  : "No student imports yet"
              }
              description={
                hasActiveFilters
                  ? "Try adjusting your search keywords or switching status filters."
                  : review
                    ? "Candidate batches submitted by Hope School representatives will appear here for your review."
                    : "Submit your first student Excel roster to begin the review and account provisioning workflow."
              }
              action={
                hasActiveFilters ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setParams(
                        (current) => {
                          const next = new URLSearchParams(current);
                          next.delete("search");
                          next.delete("page");
                          if (review) {
                            next.set("status", "Pending");
                          } else {
                            next.delete("status");
                          }
                          return next;
                        },
                        { replace: true },
                      );
                    }}
                  >
                    Reset filters
                  </Button>
                ) : !review ? (
                  <Link
                    to="/hope-school-rep/import"
                    className={buttonClassName()}
                  >
                    Upload student roster
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              <DataTable
                rows={query.data.items}
                rowKey="id"
                columns={[
                  {
                    key: "fileName",
                    label: "Batch File & ID",
                    render: (batch) => (
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                          <FileSpreadsheet className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            className="block truncate font-semibold text-brand-800 transition-colors hover:text-brand-600 hover:underline"
                            to={`${basePath}/${batch.id}${params.get("classId") ? `?classId=${encodeURIComponent(params.get("classId")!)}` : ""}`}
                            state={{ importListSearch: location.search }}
                          >
                            {batch.fileName || `Student Import #${batch.id}`}
                          </Link>
                          <span className="font-mono text-[11px] text-ink-subtle">
                            Batch #{batch.id}
                          </span>
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "status",
                    label: "Status",
                    render: (batch) => (
                      <ImportBatchStatusBadge status={batch.status} />
                    ),
                  },
                  {
                    key: "totalRecords",
                    label: "Students",
                    render: (batch) => (
                      <span className="inline-flex items-center rounded-md bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink">
                        {batch.totalRecords} students
                      </span>
                    ),
                  },
                  ...(review
                    ? [
                        {
                          key: "submittedByName",
                          label: "Submitted By",
                          render: (batch: (typeof query.data.items)[0]) => (
                            <div className="flex items-center gap-1.5 text-xs text-ink">
                              <User className="h-3.5 w-3.5 text-ink-muted" />
                              <span>
                                {batch.submittedByName || "Representative"}
                              </span>
                            </div>
                          ),
                        },
                      ]
                    : []),
                  {
                    key: "createdAt",
                    label: "Submitted",
                    render: (batch) => (
                      <div className="text-xs">
                        <span className="text-ink font-medium">
                          {fromNow(batch.createdAt)}
                        </span>
                        <span className="block text-[11px] text-ink-subtle">
                          {formatDateTime(batch.createdAt)}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: "reviewedAt",
                    label: "Review Decision",
                    render: (batch) =>
                      batch.reviewedAt ? (
                        <div className="text-xs">
                          <span className="text-ink font-medium">
                            {batch.reviewedByName || "Reviewed"}
                          </span>
                          <span className="block text-[11px] text-ink-subtle">
                            {formatDateTime(batch.reviewedAt)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-amber-700 italic">
                          Awaiting review
                        </span>
                      ),
                  },
                  {
                    key: "action",
                    label: "Action",
                    align: "right",
                    width: "120px",
                    render: (batch) => {
                      const isPendingReview =
                        review && batch.status === "Pending";
                      return (
                        <div className="flex items-center justify-end">
                          <Link
                            to={`${basePath}/${batch.id}${params.get("classId") ? `?classId=${encodeURIComponent(params.get("classId")!)}` : ""}`}
                            state={{ importListSearch: location.search }}
                            className={cn(
                              "group inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-xs transition-all duration-150 active:scale-[0.98]",
                              isPendingReview
                                ? "bg-brand-600 text-white hover:bg-brand-700 hover:shadow-md"
                                : "border border-line bg-surface text-ink hover:border-brand-300 hover:bg-brand-50 hover:text-brand-900",
                            )}
                          >
                            {isPendingReview ? (
                              <>
                                <FileCheck2 className="h-3.5 w-3.5 text-white/90 transition-transform duration-150 group-hover:scale-110" />
                                <span>Review</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5 text-ink-subtle transition-colors duration-150 group-hover:text-brand-700" />
                                <span>Details</span>
                              </>
                            )}
                            <ArrowRight
                              className={cn(
                                "h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5",
                                isPendingReview
                                  ? "text-white/80"
                                  : "text-ink-subtle group-hover:text-brand-700",
                              )}
                            />
                          </Link>
                        </div>
                      );
                    },
                  },
                ]}
              />

              <Pagination
                page={pageNumber}
                pageSize={pageSize}
                totalPages={query.data.totalPages}
                totalCount={query.data.totalCount}
                disabled={query.isFetching}
                onChange={(value) => changeParam("page", String(value), false)}
                onPageSizeChange={(value) =>
                  changeParam("pageSize", String(value))
                }
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
