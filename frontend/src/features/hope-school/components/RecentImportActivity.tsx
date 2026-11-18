import { Link } from "react-router-dom";
import { ArrowRight, FileSpreadsheet, History } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { fromNow } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import ImportBatchStatusBadge from "@/features/student-imports/components/ImportBatchStatusBadge";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";

const HISTORY_PATH = "/hope-school-rep/import/history";

/** The five most recent student lists (shared across all representatives) and their review outcome. */
export default function RecentImportActivity() {
  useTranslation("hopeRep");
  const query = useImportBatches({ pageNumber: 1, pageSize: 5 });
  const batches = query.data?.items ?? [];

  return (
    <section className="rounded-xl border border-line bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <History size={18} className="text-brand-700" />
            {tr("hopeRep:recentHeading")}
          </h2>
          <p className="text-xs text-ink-muted">{tr("hopeRep:recentIntro")}</p>
        </div>
        <Link
          to={HISTORY_PATH}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900"
        >
          {tr("hopeRep:viewAllLists")}
          <ArrowRight size={13} />
        </Link>
      </div>

      {query.isPending && <LoadingState label={tr("hopeRep:recentLoading")} />}

      {query.isError && (
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      )}

      {query.isSuccess && batches.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line p-5 text-sm text-ink-muted">
          <span>{tr("hopeRep:recentEmpty")}</span>
          <Link
            to="/hope-school-rep/import"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800"
          >
            <FileSpreadsheet size={14} />
            {tr("hopeRep:uploadRoster")}
          </Link>
        </div>
      )}

      {batches.length > 0 && (
        <ul className="divide-y divide-line">
          {batches.map((batch) => (
            <li key={batch.id}>
              <Link
                to={`${HISTORY_PATH}/${batch.id}`}
                className="flex flex-col gap-2 py-3 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:px-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {batch.fileName || tr("hopeRep:batchId", { id: batch.id })}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {tr("hopeRep:recentRow", {
                      count: batch.totalRecords,
                      className: batch.className ?? "—",
                      name: batch.submittedByName,
                    })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs text-ink-muted">
                  <span>
                    {batch.reviewedAt
                      ? tr("hopeRep:recentReviewed", {
                          time: fromNow(batch.reviewedAt),
                        })
                      : tr("hopeRep:recentSubmitted", {
                          time: fromNow(batch.createdAt),
                        })}
                  </span>
                  <ImportBatchStatusBadge status={batch.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {query.data && query.data.totalCount > batches.length && (
        <p className="mt-3 text-xs text-ink-subtle">
          {tr("hopeRep:recentMore", {
            count: formatNumber(query.data.totalCount - batches.length),
          })}
        </p>
      )}
    </section>
  );
}
