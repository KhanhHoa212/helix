import { buildImportReportCsv } from "@/features/student-imports/utils/importReport";
import { UiNotice } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { useRef, useState, useMemo } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "@/shared/utils/toast";
import {
  UserPlus,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  Download,
  Search,
  Copy,
  Check,
  Users,
  UserCheck,
  UserX,
} from "lucide-react";
import { Button, DataTable, Field, InlineNotice, Modal } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import {
  useCancelImportBatch,
  useImportBatch,
  useReviewImportBatch,
} from "@/features/student-imports/hooks/useStudentImports";
import ImportBatchStatusBadge from "@/features/student-imports/components/ImportBatchStatusBadge";
import ImportRequestError from "@/features/student-imports/components/ImportRequestError";
import { BatchEnrollModal } from "@/features/student-imports/components/BatchEnrollModal";
import type { ImportBatchRow } from "@/features/student-imports/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime, fromNow } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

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
  const mutation = useReviewImportBatch(id);
  const cancelMutation = useCancelImportBatch(id);

  const [dialog, setDialog] = useState<"approve" | "reject" | "cancel" | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [updateExistingProfiles, setUpdateExistingProfiles] = useState(false);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  // Table filters
  const [rowSearch, setRowSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState<"all" | "new" | "skipped">(
    "all",
  );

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

  function copyToClipboard(text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedEmail(text);
    toast.success(<UiNotice message={{ key: "imports:copied" }} />);
    setTimeout(() => setCopiedEmail(null), 2000);
  }

  function exportCsvReport() {
    if (!query.data) return;
    const batch = query.data;
    const blob = new Blob([buildImportReportCsv(batch)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `student_import_batch_${batch.id}_report.csv`,
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(<UiNotice message={{ key: "imports:csvExported" }} />);
  }

  async function decide(action: "approve" | "reject") {
    const batch = query.data;
    if (
      !batch ||
      batch.status !== "Pending" ||
      actionInFlight.current ||
      conflict
    )
      return;

    if (action === "reject" && (!reason.trim() || reason.trim().length > 500)) {
      toast.error(<UiNotice message={{ key: "imports:reasonRequired" }} />);
      return;
    }

    actionInFlight.current = true;
    setError(null);
    try {
      await mutation.mutateAsync({
        action,
        expectedUpdatedAt: batch.updatedAt,
        rejectionReason: reason.trim(),
        updateExistingProfiles,
      });
      setDialog(null);
      setReason("");
      toast.success(
        <UiNotice
          message={{
            key:
              action === "approve"
                ? "imports:approvedFeedback"
                : "imports:rejectedFeedback",
          }}
        />,
      );
    } catch (cause) {
      setError(cause);
      if (normalizeApiError(cause).status === 409) {
        setDialog(null);
        setConflict(true);
        void query.refetch();
      }
    } finally {
      actionInFlight.current = false;
    }
  }

  async function handleCancel() {
    const batch = query.data;
    if (
      !batch ||
      batch.status !== "Pending" ||
      actionInFlight.current ||
      conflict
    )
      return;

    actionInFlight.current = true;
    setError(null);
    try {
      await cancelMutation.mutateAsync({
        expectedUpdatedAt: batch.updatedAt,
      });
      setDialog(null);
      toast.success(
        <UiNotice message={{ key: "imports:cancelledFeedback" }} />,
      );
    } catch (cause) {
      setError(cause);
      if (normalizeApiError(cause).status === 409) {
        setDialog(null);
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

  const batch = query.data;
  const busy = mutation.isPending || cancelMutation.isPending;

  const createdCount = useMemo(
    () => batch?.rows.filter((row) => row.createdUserId != null).length ?? 0,
    [batch?.rows],
  );

  const skippedCount = useMemo(
    () => (batch?.rows.length ?? 0) - createdCount,
    [batch?.rows, createdCount],
  );

  const initialClassParam =
    new URLSearchParams(location.search).get("classId") ??
    new URLSearchParams(listSearch).get("classId");
  const initialClassId = Number(initialClassParam);

  const filteredRows = useMemo(() => {
    if (!batch) return [];
    return batch.rows.filter((row) => {
      if (accountFilter === "new" && !row.createdUserId) return false;
      if (accountFilter === "skipped" && row.createdUserId) return false;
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
  }, [batch, accountFilter, rowSearch]);

  if (!Number.isSafeInteger(id) || id < 1) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={{ message: t("imports:notFound") }} />
      </div>
    );
  }

  if (query.isPending)
    return <LoadingState label={t("imports:loadingDetail")} />;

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
                disabled={busy || conflict || query.isFetching}
                onClick={() => {
                  setError(null);
                  setDialog("approve");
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
                  setDialog("reject");
                }}
              >
                {t("imports:reject")}
              </Button>
            </>
          )}

          {!review && batch.status === "Pending" && (
            <Button
              variant="danger"
              icon={Ban}
              disabled={busy || conflict || query.isFetching}
              onClick={() => {
                setError(null);
                setDialog("cancel");
              }}
            >
              {t("imports:cancelSubmission")}
            </Button>
          )}

          {review && batch.status === "Approved" && (
            <Button
              variant="primary"
              icon={UserPlus}
              disabled={busy || query.isFetching}
              onClick={() => setEnrollModalOpen(true)}
            >
              {t("imports:enroll")}
            </Button>
          )}
        </div>
      </div>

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
            <span className="text-xs font-semibold">
              {t("imports:totalStudents")}
            </span>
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
            <span className="text-xs font-semibold">
              {t("imports:accountsCreated")}
            </span>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-emerald-700">
            {formatNumber(batch.status === "Approved" ? createdCount : 0)}
          </div>
          <span className="mt-1 block text-[11px] text-emerald-600">
            {batch.status === "Approved"
              ? t("imports:newActivation")
              : batch.status === "Pending"
                ? t("imports:pendingApproval")
                : t("imports:closedNoAccounts")}
          </span>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2 p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">
              {t("imports:existingAccounts")}
            </span>
            <UserX className="h-4 w-4 text-ink-subtle" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-ink-muted">
            {batch.status === "Approved" ? formatNumber(skippedCount) : "—"}
          </div>
          <span className="mt-1 block text-[11px] text-ink-subtle">
            {batch.status === "Approved"
              ? t("imports:existingPreserved")
              : batch.status === "Pending"
                ? t("imports:calculatedApproval")
                : t("imports:notProcessed")}
          </span>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">
              {t("imports:batchStatus")}
            </span>
            <Clock className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2.5">
            <ImportBatchStatusBadge status={batch.status} />
          </div>
          <span className="mt-2 block text-[11px] text-ink-subtle">
            {batch.status === "Cancelled"
              ? t("imports:cancelledAt", {
                  date: formatDateTime(batch.updatedAt),
                })
              : batch.reviewedAt
                ? t("imports:reviewedRelative", {
                    time: fromNow(batch.reviewedAt),
                  })
                : batch.status === "Pending"
                  ? t("imports:awaitingDecision")
                  : t("imports:reviewCompleted")}
          </span>
        </div>
      </div>

      {/* Contextual Status Banner Card */}
      {batch.status === "Approved" && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-emerald-950">
                  {t("imports:approvedTitle")}
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-emerald-800">
                  {skippedCount > 0
                    ? createdCount > 0
                      ? t("imports:approvedMixed", {
                          created: formatNumber(createdCount),
                          existing: formatNumber(skippedCount),
                        })
                      : t("imports:approvedExisting", {
                          created: formatNumber(createdCount),
                          existing: formatNumber(skippedCount),
                        })
                    : t("imports:approvedNew", {
                        created: formatNumber(createdCount),
                        existing: formatNumber(skippedCount),
                      })}
                </p>
                {batch.reviewedAt && (
                  <p className="mt-1 text-[11px] text-emerald-700">
                    {t("imports:reviewedBy", {
                      name: batch.reviewedByName || t("imports:coordinator"),
                      time: formatDateTime(batch.reviewedAt),
                    })}
                  </p>
                )}
              </div>
            </div>

            {review && (
              <Button
                variant="primary"
                icon={UserPlus}
                onClick={() => setEnrollModalOpen(true)}
                className="shrink-0 shadow-xs"
              >
                {t("imports:enroll")}
              </Button>
            )}
          </div>
        </div>
      )}

      {batch.status === "Pending" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Clock className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                {t("imports:awaitingTitle")}
              </h3>
              <p className="mt-0.5 text-xs text-amber-800">
                {t("imports:pendingHelp")}
              </p>
            </div>
          </div>
        </div>
      )}

      {batch.status === "Rejected" && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <XCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-rose-950">
                {t("imports:rejectedTitle")}
              </h3>
              <p className="mt-0.5 text-xs text-rose-800">
                {t("imports:reviewerFeedback")}
              </p>
              <div className="mt-2 rounded-xl border border-rose-200/80 bg-white p-3 text-xs italic text-rose-900 shadow-2xs">
                &ldquo;
                {batch.rejectionReason || t("imports:noFeedback")}
                &rdquo;
              </div>
              {batch.reviewedAt && (
                <p className="mt-2 text-[11px] text-rose-700">
                  {t("imports:reviewedBy", {
                    name: batch.reviewedByName || t("imports:coordinator"),
                    time: formatDateTime(batch.reviewedAt),
                  })}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {batch.status === "Cancelled" && (
        <div className="rounded-2xl border border-slate-200 bg-slate-100/70 p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {t("imports:cancelledTitle")}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {t("imports:cancelledHelp")}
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
            {batch.status === "Approved" && (
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-2 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setAccountFilter("all")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-semibold transition-colors",
                    accountFilter === "all"
                      ? "bg-white text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {t("imports:rowsAll", { count: batch.rows.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setAccountFilter("new")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-semibold transition-colors",
                    accountFilter === "new"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-emerald-700 hover:bg-emerald-50",
                  )}
                >
                  {t("imports:rowsCreated", { count: createdCount })}
                </button>
                <button
                  type="button"
                  onClick={() => setAccountFilter("skipped")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-semibold transition-colors",
                    accountFilter === "skipped"
                      ? "bg-brand-800 text-white shadow-xs"
                      : "text-ink-muted hover:bg-surface-2",
                  )}
                >
                  {t("imports:rowsSkipped", { count: skippedCount })}
                </button>
              </div>
            )}

            <div className="relative min-w-0 w-full sm:w-auto sm:min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <input
                type="search"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder={t("imports:searchStudents")}
                aria-label={t("imports:searchStudents")}
                className="h-9 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="max-h-[34rem] overflow-auto rounded-xl border border-line bg-white shadow-xs">
          <DataTable<ImportBatchRow>
            rows={filteredRows}
            rowKey="id"
            emptyTitle={t("imports:noMatchingRows")}
            emptyText={t("imports:noMatchingRowsHelp")}
            columns={[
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
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-xs font-bold text-brand-800">
                      {row.fullName
                        ? row.fullName.trim()[0].toUpperCase()
                        : "?"}
                    </div>
                    <span className="font-semibold text-ink">
                      {row.fullName}
                    </span>
                  </div>
                ),
              },
              {
                key: "email",
                label: t("imports:emailAddress"),
                render: (row) => (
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
                ),
              },
              {
                key: "phone",
                label: t("imports:phone"),
                render: (row) => (
                  <span className="text-xs text-ink-muted">
                    {row.phone || "—"}
                  </span>
                ),
              },
              ...(batch.status === "Approved"
                ? [
                    {
                      key: "createdUserId",
                      label: t("imports:accountStatus"),
                      render: (row: ImportBatchRow) =>
                        row.createdUserId ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            <span>
                              {t("imports:userId", { id: row.createdUserId })}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                            <Ban className="h-3 w-3 text-ink-subtle" />
                            <span>{t("imports:existingSkipped")}</span>
                          </span>
                        ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </section>

      {/* Approve Modal */}
      <Modal
        open={dialog === "approve"}
        title={t("imports:approveTitle")}
        description={t("imports:approveDescription")}
        onClose={busy ? undefined : () => setDialog(null)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              {t("imports:cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void decide("approve")}
            >
              {busy ? t("imports:approving") : t("imports:confirmApprove")}
            </Button>
          </>
        }
      >
        {error ? (
          <ImportRequestError error={error} />
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface-2 p-4 text-xs leading-relaxed text-ink-muted">
              <p>
                {t("imports:approvingSummary", {
                  id: batch.id,
                  count: batch.totalRecords,
                })}
              </p>
              <ul className="mt-2 list-disc pl-4 space-y-1">
                <li>{t("imports:createStudentAccounts")}</li>
                <li>{t("imports:activationQueued")}</li>
                <li>{t("imports:skipExisting")}</li>
              </ul>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-line p-3 hover:bg-surface-2 transition-colors">
              <input
                type="checkbox"
                checked={updateExistingProfiles}
                onChange={(e) => setUpdateExistingProfiles(e.target.checked)}
                disabled={busy}
                className="mt-0.5 h-4 w-4 rounded border-line text-brand-700 focus:ring-brand-600"
              />
              <div className="text-xs">
                <span className="font-semibold text-ink">
                  {t("imports:updateProfiles")}
                </span>
                <p className="mt-0.5 text-ink-muted">
                  {t("imports:updateProfilesHelp")}
                </p>
              </div>
            </label>
          </div>
        )}
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={dialog === "reject"}
        title={t("imports:rejectTitle")}
        description={t("imports:rejectDescription")}
        onClose={busy ? undefined : () => setDialog(null)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              {t("imports:cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={busy || !reason.trim() || reason.trim().length > 500}
              onClick={() => void decide("reject")}
            >
              {busy ? t("imports:rejecting") : t("imports:confirmReject")}
            </Button>
          </>
        }
      >
        {error ? <ImportRequestError error={error} /> : null}
        <div className="space-y-3">
          <Field label={t("imports:reasonLabel")} required>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("imports:reasonExample")}
              maxLength={500}
              rows={4}
              disabled={busy}
              className="w-full rounded-xl border border-line bg-white p-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>{t("imports:quickTags")}</span>
              <span>{formatNumber(reason.length)}/500</span>
            </div>
          </Field>

          {/* Quick preset chips */}
          <div className="flex flex-wrap gap-1.5">
            {(["cohort", "email", "names", "duplicate"] as const).map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  setReason((prev) => {
                    const text = t(`imports:quickReasons.${tag}`);
                    return prev ? `${prev}. ${text}` : text;
                  })
                }
                className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:bg-surface hover:text-ink transition-colors"
              >
                + {t(`imports:quickReasons.${tag}`)}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={dialog === "cancel"}
        title={t("imports:cancelTitle")}
        description={t("imports:cancelDescription")}
        onClose={busy ? undefined : () => setDialog(null)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDialog(null)}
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

      {/* Batch Enroll Modal */}
      <BatchEnrollModal
        open={enrollModalOpen}
        onClose={() => setEnrollModalOpen(false)}
        batchId={batch.id}
        initialClassId={
          Number.isSafeInteger(initialClassId) && initialClassId > 0
            ? initialClassId
            : undefined
        }
        onSuccess={(result) => {
          toast.success(
            <UiNotice
              message={{
                key: "imports:enrolledFeedback",
                values: {
                  count: result.enrolledCount,
                  name: result.className,
                  active: result.totalActiveInClass,
                  capacity: result.classCapacity,
                },
              }}
            />,
          );
          void reload();
        }}
      />
    </div>
  );
}
