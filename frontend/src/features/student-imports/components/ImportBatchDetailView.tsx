import { buildImportReportCsv } from "@/features/student-imports/utils/importReport";
import { UiNotice } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { getLanguage } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { studentImportsApi } from "@/features/student-imports/api/studentImportsApi";
import { formatNumber } from "@/shared/i18n/formatting";
import { useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "@/shared/utils/toast";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Square,
  UserCheck,
  Users,
  UserX,
  XCircle,
} from "lucide-react";
import { Button, DataTable, Field, InlineNotice, Modal } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import {
  useCancelImportBatch,
  useImportBatch,
  useReviewBatchDecisions,
} from "@/features/student-imports/hooks/useStudentImports";
import ImportBatchStatusBadge from "@/features/student-imports/components/ImportBatchStatusBadge";
import ImportRejectionNotice from "@/features/student-imports/components/ImportRejectionNotice";
import ImportTargetClassCard from "@/features/student-imports/components/ImportTargetClassCard";
import ImportRequestError from "@/features/student-imports/components/ImportRequestError";
import type { ImportBatchRow } from "@/features/student-imports/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime, fromNow } from "@/shared/utils/date";
import { downloadBlob } from "@/shared/utils/downloadFile";

/** The batch was reviewed, cancelled or edited by someone else: the page must reload. */
function isConcurrentChange(cause: unknown) {
  const apiError = normalizeApiError(cause);
  return apiError.status === 409 && apiError.code === "IMPORT_CHANGED";
}

export default function ImportBatchDetailView({
  basePath,
  review = false,
}: {
  basePath: string;
  review?: boolean;
}) {
  const { t } = useTranslation();
  const { id: routeId } = useParams();
  const id = Number(routeId);
  const location = useLocation();

  const query = useImportBatch(id);
  const reviewDecisionsMutation = useReviewBatchDecisions(id);
  const cancelMutation = useCancelImportBatch(id);

  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [defaultRejectionReason, setDefaultRejectionReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  // Per-row decision states for Coordinator review (Q1, Q3)
  const [deselectedRowIds, setDeselectedRowIds] = useState<Set<number>>(new Set());
  const [phoneUpdateRowIds, setPhoneUpdateRowIds] = useState<Set<number>>(new Set());
  // "Reject all" opens the confirmation without touching the per-row selection,
  // so cancelling the dialog leaves the coordinator's checkboxes as they were.
  const [rejectAllMode, setRejectAllMode] = useState(false);

  // Table filters & pagination
  const [rowSearch, setRowSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Accepted" | "Rejected" | "Skipped" | "Pending">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const handleRowSearch = (val: string) => {
    setRowSearch(val);
    setPage(1);
  };

  const handleStatusFilter = (val: "all" | "Accepted" | "Rejected" | "Skipped" | "Pending") => {
    setStatusFilter(val);
    setPage(1);
  };

  const actionInFlight = useRef(false);

  const state = location.state as { importListSearch?: unknown } | null;
  const listSearch =
    typeof state?.importListSearch === "string" &&
    state.importListSearch.startsWith("?")
      ? state.importListSearch
      : "";

  const backLink = (
    <Link
      to={`${basePath}${listSearch}`}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 transition-colors hover:text-brand-900"
    >
      <ArrowLeft className="h-4 w-4" />
      <span>{t("imports:backList")}</span>
    </Link>
  );

  const batch = query.data;

  const pendingRows = useMemo(
    () => batch?.rows.filter((row) => row.reviewStatus === "Pending") ?? [],
    [batch?.rows],
  );

  // Rows that the pending decision will accept (none while "Reject all" is being confirmed).
  const isAccepting = (rowId: number) => !rejectAllMode && !deselectedRowIds.has(rowId);

  const selectedCount = useMemo(
    () => (rejectAllMode ? 0 : pendingRows.filter((r) => !deselectedRowIds.has(r.id)).length),
    [pendingRows, deselectedRowIds, rejectAllMode],
  );

  // A phone update only applies to a row that is being accepted.
  const phoneUpdateCount = useMemo(
    () =>
      rejectAllMode
        ? 0
        : pendingRows.filter((r) => phoneUpdateRowIds.has(r.id) && !deselectedRowIds.has(r.id)).length,
    [pendingRows, phoneUpdateRowIds, deselectedRowIds, rejectAllMode],
  );

  function closeReviewModal() {
    setReviewModalOpen(false);
    setRejectAllMode(false);
  }

  const acceptedCount = useMemo(
    () => batch?.rows.filter((row) => row.reviewStatus === "Accepted").length ?? 0,
    [batch?.rows],
  );

  const rejectedCount = useMemo(
    () => batch?.rows.filter((row) => row.reviewStatus === "Rejected").length ?? 0,
    [batch?.rows],
  );

  const skippedCount = useMemo(
    () => batch?.rows.filter((row) => row.reviewStatus === "Skipped").length ?? 0,
    [batch?.rows],
  );

  const activeStatusCount = useMemo(() => {
    return [
      acceptedCount > 0,
      rejectedCount > 0,
      skippedCount > 0,
      pendingRows.length > 0,
    ].filter(Boolean).length;
  }, [acceptedCount, rejectedCount, skippedCount, pendingRows.length]);

  function isRowSelected(rowId: number) {
    return !deselectedRowIds.has(rowId);
  }

  function toggleRowSelection(rowId: number) {
    setDeselectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) {
        next.delete(rowId);
      } else {
        next.add(rowId);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    if (deselectedRowIds.size === 0) {
      setDeselectedRowIds(new Set(pendingRows.map((r) => r.id)));
    } else {
      setDeselectedRowIds(new Set());
    }
  }

  function togglePhoneUpdate(rowId: number) {
    setPhoneUpdateRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) {
        next.delete(rowId);
      } else {
        next.add(rowId);
      }
      return next;
    });
  }

  function copyToClipboard(text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedEmail(text);
    toast.success(<UiNotice message={{ key: "imports:copied" }} />);
    setTimeout(() => setCopiedEmail(null), 2000);
  }

  // Hope School: get the rejected students back as an import file to fix and submit again.
  const [downloadingRejected, setDownloadingRejected] = useState(false);
  async function downloadRejectedRows() {
    if (!batch || downloadingRejected) return;
    setDownloadingRejected(true);
    try {
      const blob = await studentImportsApi.rejectedRows(batch.id, {
        params: { language: getLanguage() },
      });
      downloadBlob(blob, `student_list_${batch.id}_rejected.xlsx`);
      toast.success(t("imports:rejectedDownloaded"));
    } catch (cause) {
      toast.error(getErrorMessage(normalizeApiError(cause)));
    } finally {
      setDownloadingRejected(false);
    }
  }

  function exportCsvReport() {
    if (!batch) return;
    const blob = new Blob([buildImportReportCsv(batch)], {
      type: "text/csv;charset=utf-8",
    });
    downloadBlob(blob, `student_import_batch_${batch.id}_report.csv`);
    toast.success(<UiNotice message={{ key: "imports:csvExported" }} />);
  }

  async function submitReviewDecisions() {
    if (!batch || batch.status !== "Pending" || actionInFlight.current || conflict) return;

    actionInFlight.current = true;
    setError(null);

    try {
      const rowDecisions = batch.rows
        .filter((r) => r.reviewStatus === "Pending")
        .map((r) => {
          const accept = isAccepting(r.id);
          return {
            rowId: r.id,
            accept,
            updateName: false, // Name is automatically updated by the backend
            updatePhone: accept && phoneUpdateRowIds.has(r.id),
            rejectionReason: accept ? undefined : defaultRejectionReason.trim() || undefined,
          };
        });

      await reviewDecisionsMutation.mutateAsync({
        expectedUpdatedAt: batch.updatedAt,
        rowDecisions,
        defaultRejectionReason: defaultRejectionReason.trim() || undefined,
      });

      closeReviewModal();
      toast.success(t("imports:reviewSuccessToast"));
    } catch (cause) {
      setError(cause);
      // Only a concurrent change means "reload first". Other 409s (class full,
      // class closed, program not published) stay in the dialog with their message.
      if (isConcurrentChange(cause)) {
        closeReviewModal();
        setConflict(true);
        void query.refetch();
      }
    } finally {
      actionInFlight.current = false;
    }
  }

  async function handleCancel() {
    if (!batch || batch.status !== "Pending" || actionInFlight.current || conflict) return;

    actionInFlight.current = true;
    setError(null);
    try {
      await cancelMutation.mutateAsync({
        expectedUpdatedAt: batch.updatedAt,
      });
      setCancelDialogOpen(false);
      toast.success(<UiNotice message={{ key: "imports:cancelledFeedback" }} />);
    } catch (cause) {
      setError(cause);
      if (isConcurrentChange(cause)) {
        setCancelDialogOpen(false);
        setConflict(true);
        void query.refetch();
      }
    } finally {
      actionInFlight.current = false;
    }
  }

  async function reload() {
    const result = await query.refetch();
    if (!result.isError) {
      setConflict(false);
      setError(null);
      toast.success(<UiNotice message={{ key: "imports:detailUpdated" }} />);
    }
  }

  const busy = reviewDecisionsMutation.isPending || cancelMutation.isPending;

  const filteredRows = useMemo(() => {
    if (!batch) return [];
    return batch.rows.filter((row) => {
      if (statusFilter !== "all" && row.reviewStatus !== statusFilter) return false;
      if (!rowSearch.trim()) return true;

      const term = rowSearch.toLowerCase().trim();
      return (
        row.fullName?.toLowerCase().includes(term) ||
        row.email?.toLowerCase().includes(term) ||
        row.phone?.toLowerCase().includes(term) ||
        String(row.sourceRowNumber).includes(term) ||
        (row.createdUserId && String(row.createdUserId).includes(term))
      );
    });
  }, [batch, statusFilter, rowSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  if (!Number.isSafeInteger(id) || id < 1) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={{ message: t("imports:notFound") }} />
      </div>
    );
  }

  if (query.isPending) return <LoadingState label={t("imports:loadingDetail")} />;

  if (query.isError) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  if (!batch) return null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* Back button */}
      <div>{backLink}</div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-1">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[24px] font-extrabold text-brand-950">
              {batch.fileName || t("imports:batchName", { id: batch.id })}
            </h1>
            <ImportBatchStatusBadge status={batch.status} />
          </div>
          <p className="mt-1 text-[14px] text-ink-muted">
            {t("imports:submittedSummary", {
              name: batch.submittedByName,
              relative: fromNow(batch.createdAt),
              time: formatDateTime(batch.createdAt),
              count: batch.totalRecords,
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            icon={RefreshCw}
            disabled={query.isFetching || busy}
            onClick={() => void reload()}
          >
            {query.isFetching ? t("imports:reloading") : t("imports:reload")}
          </Button>

          <Button variant="secondary" icon={Download} onClick={exportCsvReport}>
            {t("imports:export")}
          </Button>

          {review && batch.status === "Pending" && (
            <>
              <Button
                variant="primary"
                icon={CheckCircle2}
                disabled={busy || conflict || query.isFetching || selectedCount === 0}
                onClick={() => {
                  setError(null);
                  setReviewModalOpen(true);
                }}
              >
                {t("imports:approve")}
              </Button>
              <Button
                variant="danger"
                icon={XCircle}
                disabled={busy || conflict || query.isFetching}
                onClick={() => {
                  setError(null);
                  setRejectAllMode(true);
                  setReviewModalOpen(true);
                }}
              >
                {t("imports:rejectAll")}
              </Button>
            </>
          )}

          {!review && rejectedCount > 0 && (
            <Button
              variant="secondary"
              icon={FileSpreadsheet}
              disabled={downloadingRejected}
              title={t("imports:resubmitRejectedHelp")}
              onClick={() => void downloadRejectedRows()}
            >
              {t("imports:resubmitRejected", { count: rejectedCount })}
            </Button>
          )}

          {!review && batch.status === "Pending" && (
            <Button
              variant="danger"
              icon={Ban}
              disabled={busy || conflict || query.isFetching}
              onClick={() => {
                setError(null);
                setCancelDialogOpen(true);
              }}
            >
              {t("imports:cancelSubmission")}
            </Button>
          )}
        </div>
      </div>

      {/* Rejection Notice Banner */}
      {batch.status === "Rejected" && batch.rejectionReason && (
        <ImportRejectionNotice
          reason={batch.rejectionReason}
          reviewedByName={batch.reviewedByName}
          reviewedAt={batch.reviewedAt}
        />
      )}

      {/* Target Class Info Banner */}
      <ImportTargetClassCard batch={batch} review={review} />

      {/* Conflict notice */}
      {conflict && (
        <InlineNotice tone="warning" title={t("imports:conflictTitle")}>
          {t("imports:conflictHelp")}
        </InlineNotice>
      )}

      {/* Top Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">{t("imports:totalStudents")}</span>
            <Users className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-ink">
            {formatNumber(batch.totalRecords)}
          </div>
          <span className="mt-1 block text-[11px] text-ink-subtle">
            {t("imports:excelRows")}
          </span>
        </div>

        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-5 shadow-xs">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-xs font-semibold">{t("imports:cardAccepted")}</span>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </div>
          {/* While pending, show what this review will do, not the (still zero) result. */}
          <div className="mt-2 text-3xl font-extrabold text-emerald-700">
            {formatNumber(batch.status === "Pending" ? selectedCount : acceptedCount)}
          </div>
          <span className="mt-1 block text-[11px] text-emerald-600">
            {batch.status === "Approved"
              ? t("imports:statusActivatedAndEnrolled")
              : batch.status === "Pending"
                ? t("imports:statusSelectedToReview", { count: selectedCount })
                : t("imports:closedNoAccounts")}
          </span>
        </div>

        <div className="rounded-2xl border border-rose-200/80 bg-rose-50/30 p-5 shadow-xs">
          <div className="flex items-center justify-between text-rose-800">
            <span className="text-xs font-semibold">{t("imports:cardRejected")}</span>
            <UserX className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-rose-700">
            {formatNumber(batch.status === "Pending" ? pendingRows.length - selectedCount : rejectedCount)}
          </div>
          <span className="mt-1 block text-[11px] text-rose-600">
            {batch.status === "Pending"
              ? t("imports:statusWillBeRejected", { count: pendingRows.length - selectedCount })
              : t("imports:statusNotAdmitted")}
          </span>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">{t("imports:cardSkipped")}</span>
            <Ban className="h-4 w-4 text-ink-subtle" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-ink-muted">
            {formatNumber(skippedCount)}
          </div>
          <span className="mt-1 block text-[11px] text-ink-subtle">
            {batch.status === "Cancelled"
              ? t("imports:cancelledAt", {
                  date: formatDateTime(batch.updatedAt),
                })
              : skippedCount > 0
                ? t("imports:statusAlreadyEnrolled")
                : t("imports:statusNoSkipped")}
          </span>
        </div>
      </div>

      {/* Review Guidelines for Coordinator */}
      {review && batch.status === "Pending" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Clock className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                {t("imports:guidelinesTitle")}
              </h3>
              <p className="mt-1 text-xs text-amber-900 leading-relaxed">
                • {t("imports:guidelinesBullet1")}<br />
                • {t("imports:guidelinesBullet2")}<br />
                • {t("imports:guidelinesBullet3")}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Student List Section */}
      <section className="space-y-4 rounded-2xl border border-line bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-ink">
              {t("imports:rosterTitle", { count: batch.rows.length })}
            </h2>
            <p className="text-xs text-ink-muted">
              {t("imports:rosterSource", {
                name: batch.fileName || t("imports:uploadedFile"),
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {review && batch.status === "Pending" && pendingRows.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={toggleSelectAll}
                icon={deselectedRowIds.size === 0 ? CheckSquare : Square}
              >
                {deselectedRowIds.size === 0
                  ? t("imports:deselectAll")
                  : `${t("imports:selectAll")} (${pendingRows.length})`}
              </Button>
            )}

            {activeStatusCount > 1 && (
              <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-2 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => handleStatusFilter("all")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                    statusFilter === "all" ? "bg-white text-ink shadow-xs" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {t("imports:rowsAll", { count: batch.rows.length })}
                </button>
                {acceptedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStatusFilter("Accepted")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                      statusFilter === "Accepted" ? "bg-emerald-600 text-white shadow-xs" : "text-emerald-700 hover:bg-emerald-50"
                    }`}
                  >
                    {t("imports:filterAccepted", { count: acceptedCount })}
                  </button>
                )}
                {rejectedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStatusFilter("Rejected")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                      statusFilter === "Rejected" ? "bg-rose-600 text-white shadow-xs" : "text-rose-700 hover:bg-rose-50"
                    }`}
                  >
                    {t("imports:filterRejected", { count: rejectedCount })}
                  </button>
                )}
                {skippedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStatusFilter("Skipped")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                      statusFilter === "Skipped" ? "bg-slate-600 text-white shadow-xs" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {t("imports:skippedBadge")} ({skippedCount})
                  </button>
                )}
              </div>
            )}

            <div className="relative min-w-0 w-full sm:w-auto sm:min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <input
                type="search"
                value={rowSearch}
                onChange={(e) => handleRowSearch(e.target.value)}
                placeholder={t("imports:searchStudents")}
                aria-label={t("imports:searchStudents")}
                className="h-9 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-auto rounded-xl border border-line bg-white shadow-xs">
          <DataTable<ImportBatchRow>
            rows={pagedRows}
            rowKey="id"
            emptyTitle={t("imports:noMatchingRows")}
            emptyText={t("imports:noMatchingRowsHelp")}
            columns={[
              ...(review && batch.status === "Pending"
                ? [
                    {
                      key: "selection",
                      label: t("imports:colApprove"),
                      render: (row: ImportBatchRow) => {
                        if (row.reviewStatus !== "Pending") return null;
                        const isSelected = isRowSelected(row.id);
                        return (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRowSelection(row.id)}
                            className="h-4 w-4 rounded border-line text-brand-600 focus:ring-brand-500 cursor-pointer"
                            aria-label={t("imports:selectStudentAria", { name: row.fullName })}
                          />
                        );
                      },
                    },
                  ]
                : []),
              {
                key: "sourceRowNumber",
                label: t("imports:excelRow"),
                render: (row) => (
                  <span className="font-mono text-xs font-semibold text-ink-muted">
                    #{row.sourceRowNumber}
                  </span>
                ),
              },
              {
                key: "fullName",
                label: t("imports:studentName"),
                render: (row) => (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-xs font-bold text-brand-800">
                        {row.fullName ? row.fullName.trim()[0].toUpperCase() : "?"}
                      </div>
                      <span className="font-semibold text-ink">{row.fullName}</span>
                    </div>

                    {row.hasNameMismatch && row.existingFullName && (
                      <div className="flex items-center gap-2 text-[11px] text-amber-700 bg-amber-50 rounded-md px-2 py-0.5">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>{t("imports:systemNameNotice", { name: row.existingFullName })}</span>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: "email",
                label: t("imports:emailAddress"),
                render: (row) => (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-xs text-ink">
                      <span>{row.email}</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(row.email)}
                        className="rounded p-1 text-ink-subtle hover:bg-surface-2 hover:text-ink"
                        title={t("imports:copyEmail")}
                      >
                        {copiedEmail === row.email ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>

                    {row.matchedUserId ? (
                      <span className="inline-flex w-fit items-center gap-1 rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-semibold text-slate-700">
                        {t("imports:existingAccountBadge", { id: row.matchedUserId })}
                      </span>
                    ) : row.createdUserId ? (
                      <span className="inline-flex w-fit items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-800">
                        {t("imports:newAccountBadge", { id: row.createdUserId })}
                      </span>
                    ) : null}
                  </div>
                ),
              },
              {
                key: "phone",
                label: t("imports:phone"),
                render: (row) => (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-ink-muted">{row.phone || "—"}</span>

                    {row.hasPhoneMismatch && row.existingPhone && (
                      <div className="flex items-center gap-2 text-[11px] text-amber-700 bg-amber-50 rounded-md px-2 py-0.5">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>{t("imports:oldPhoneNotice", { phone: row.existingPhone })}</span>
                        {review && batch.status === "Pending" && isRowSelected(row.id) && (
                          <label className="ml-auto inline-flex items-center gap-1 cursor-pointer font-medium text-brand-700">
                            <input
                              type="checkbox"
                              checked={phoneUpdateRowIds.has(row.id)}
                              onChange={() => togglePhoneUpdate(row.id)}
                              className="h-3 w-3 rounded text-brand-600"
                            />
                            {t("imports:updatePhoneLabel")}
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: "reviewStatus",
                label: t("imports:colReviewStatus"),
                render: (row) => {
                  if (batch.status === "Cancelled") {
                    return (
                      <span className="inline-flex w-fit items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        <Ban className="h-3 w-3 text-slate-500" />
                        {t("imports:status.Cancelled")}
                      </span>
                    );
                  }
                  switch (row.reviewStatus) {
                    case "Accepted":
                      return (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex w-fit items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            {t("imports:acceptedBadge")}
                          </span>
                          {row.enrollmentId && (
                            <span className="text-[10px] text-emerald-700 font-mono">
                              {t("imports:enrollmentRef", { id: row.enrollmentId })}
                            </span>
                          )}
                        </div>
                      );
                    case "Rejected":
                      return (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex w-fit items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
                            <XCircle className="h-3 w-3 text-rose-600" />
                            {t("imports:rejectedBadge")}
                          </span>
                          {/* Show row-level reason if different from batch-level reason */}
                          {row.rejectionReason && row.rejectionReason !== batch.rejectionReason && (
                            <span
                              className="max-w-xs truncate text-[10px] italic text-rose-700"
                              title={row.rejectionReason}
                            >
                              {row.rejectionReason}
                            </span>
                          )}
                        </div>
                      );
                    case "Skipped":
                      return (
                        <span className="inline-flex w-fit items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                          <Ban className="h-3 w-3 text-ink-subtle" />
                          {t("imports:skippedBadge")}
                        </span>
                      );
                    case "Pending":
                    default:
                      return (
                        <span className="inline-flex w-fit items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Clock className="h-3 w-3 text-amber-600" />
                          {t("imports:pendingRowBadge")}
                        </span>
                      );
                  }
                },
              },
            ]}
          />
        </div>

        {/* Pagination */}
        <div className="pt-2">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalCount={filteredRows.length}
            pageSize={pageSize}
            onChange={setPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setPage(1);
            }}
          />
        </div>
      </section>

      {/* Coordinator Review Modal (Submit Decisions) */}
      <Modal
        open={reviewModalOpen}
        title={t("imports:reviewModalTitle")}
        description={t("imports:reviewModalDesc")}
        onClose={busy ? undefined : closeReviewModal}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={closeReviewModal}
            >
              {t("imports:cancel")}
            </Button>
            <Button
              variant={selectedCount === 0 ? "danger" : "primary"}
              disabled={busy}
              onClick={() => void submitReviewDecisions()}
            >
              {busy
                ? t("imports:reviewSubmitting")
                : t("imports:reviewModalConfirm", {
                    accepted: selectedCount,
                    rejected: pendingRows.length - selectedCount,
                  })}
            </Button>
          </>
        }
      >
        {/* The error sits above the summary so the coordinator keeps the context. */}
        {error ? (
          <div className="mb-4">
            <ImportRequestError error={error} />
          </div>
        ) : null}
        <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface-2 p-4 text-xs leading-relaxed text-ink-muted">
              <div className="font-semibold text-ink text-sm mb-2">
                {t("imports:summaryDecisions")}
              </div>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  {t("imports:summaryAccepted", {
                    count: selectedCount,
                    name: batch.className || "",
                  })}
                </li>
                <li>
                  {t("imports:summaryRejected", {
                    count: pendingRows.length - selectedCount,
                  })}
                </li>
                {phoneUpdateCount > 0 && (
                  <li>
                    {t("imports:summaryPhoneUpdates", {
                      count: phoneUpdateCount,
                    })}
                  </li>
                )}
                <li>
                  {t("imports:summaryNameSync")}
                </li>
                <li>
                  {t("imports:summaryNewAccountsActive")}
                </li>
              </ul>
            </div>

            {pendingRows.length - selectedCount > 0 && (
              <Field label={t("imports:defaultRejectionLabel")}>
                <input
                  type="text"
                  value={defaultRejectionReason}
                  onChange={(e) => setDefaultRejectionReason(e.target.value)}
                  placeholder={t("imports:defaultRejectionPlaceholder")}
                  className="h-9 w-full rounded-xl border border-line bg-white px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none"
                />
              </Field>
            )}
          </div>
      </Modal>

      {/* Cancel Modal for HSR */}
      <Modal
        open={cancelDialogOpen}
        title={t("imports:cancelTitle")}
        description={t("imports:cancelDescription")}
        onClose={busy ? undefined : () => setCancelDialogOpen(false)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setCancelDialogOpen(false)}
            >
              {t("imports:keepSubmission")}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void handleCancel()}
            >
              {busy ? t("imports:cancelling") : t("imports:confirmCancel")}
            </Button>
          </>
        }
      >
        {error ? <ImportRequestError error={error} /> : null}
        <p className="text-xs text-ink-muted leading-relaxed">
          {t("imports:cancelSummary", {
            id: batch.id,
            count: batch.totalRecords,
          })}
        </p>
      </Modal>
    </div>
  );
}
