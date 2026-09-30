import { Link, useLocation, useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import {
  Button,
  DataTable,
  Field,
  PageHeader,
  buttonClassName,
} from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import ImportBatchStatusBadge from "@/features/student-imports/components/ImportBatchStatusBadge";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";
import type { ImportBatchStatus } from "@/features/student-imports/types";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";

const statuses: ImportBatchStatus[] = [
  "Pending",
  "Approved",
  "Rejected",
  "Cancelled",
];
const controlClass =
  "min-h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink";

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
  const statusValue = params.get("status") ?? (review ? "Pending" : "");
  const status = statuses.find((value) => value === statusValue);
  const searchTerm = params.get("search") ?? "";
  const query = useImportBatches({
    pageNumber,
    pageSize,
    status,
    searchTerm: searchTerm.trim() || undefined,
  });

  function changeParam(key: string, value: string, resetPage = true) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(key, value);
        if (resetPage) next.delete("page");
        return next;
      },
      { replace: true },
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={review ? "STUDENT INTAKE" : "HOPE SCHOOL"}
        title={review ? "Review student imports" : "Import history"}
        description={
          review
            ? "Review submitted lists before student accounts are created. Approval does not enroll students into classes."
            : "Track the lists you submitted and read review decisions."
        }
      />
      <div className="flex flex-wrap gap-3">
        {!review && (
          <Link to="/hope-school/import" className={buttonClassName()}>
            Import students
          </Link>
        )}
        <Button
          variant="secondary"
          icon={RefreshCw}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          Refresh list
        </Button>
      </div>
      <div className="grid gap-4 rounded-xl border border-line bg-white p-5 sm:grid-cols-[minmax(0,1fr)_220px]">
        <Field label="Search imports">
          <input
            type="search"
            maxLength={255}
            value={searchTerm}
            onChange={(event) => changeParam("search", event.target.value)}
            placeholder="Search by file name or submitter"
            className={controlClass}
          />
        </Field>
        <Field label="Status">
          <select
            value={status ?? ""}
            onChange={(event) => changeParam("status", event.target.value)}
            className={controlClass}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {query.isPending ? (
        <LoadingState label="Loading student imports…" />
      ) : query.isError ? (
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <section
          className="overflow-hidden rounded-xl border border-line bg-white"
          aria-label="Import batches"
        >
          <DataTable
            rows={query.data.items}
            rowKey="id"
            emptyTitle="No matching imports"
            emptyText={
              review
                ? "Submitted lists will appear here. Try another status or search."
                : "Submit a student list to start tracking it here, or adjust your filters."
            }
            columns={[
              {
                key: "fileName",
                label: "Batch",
                render: (batch) => (
                  <Link
                    className="font-semibold text-brand-700 underline underline-offset-2"
                    to={`${basePath}/${batch.id}`}
                    state={{ importListSearch: location.search }}
                  >
                    {batch.fileName || `Batch #${batch.id}`}
                  </Link>
                ),
              },
              {
                key: "status",
                label: "Status",
                render: (batch) => (
                  <ImportBatchStatusBadge status={batch.status} />
                ),
              },
              { key: "totalRecords", label: "Students" },
              ...(review
                ? [{ key: "submittedByName", label: "Submitted by" }]
                : []),
              {
                key: "createdAt",
                label: "Submitted",
                render: (batch) => formatDateTime(batch.createdAt),
              },
              {
                key: "reviewedAt",
                label: "Reviewed",
                render: (batch) =>
                  formatDateTime(batch.reviewedAt) || "Awaiting review",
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
            onPageSizeChange={(value) => changeParam("pageSize", String(value))}
          />
        </section>
      )}
    </div>
  );
}
