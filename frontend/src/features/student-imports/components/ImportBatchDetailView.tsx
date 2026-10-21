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

function csvCell(value: string): string {
  const text = value ?? "";
  const guarded = /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export default function ImportBatchDetailView({
  basePath,
  review = false,
}: {
  basePath: string;
  review?: boolean;
}) {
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
      <span>Back to import list</span>
    </Link>
  );

  function copyToClipboard(text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedEmail(text);
    toast.success("Email copied to clipboard");
    setTimeout(() => setCopiedEmail(null), 2000);
  }

  function exportCsvReport() {
    if (!query.data) return;
    const batch = query.data;
    const headers = [
      "Excel Row",
      "Full Name",
      "Email",
      "Phone",
      "Account Status",
      "User ID",
    ];

    const rows = batch.rows.map((row) => [
      row.sourceRowNumber,
      csvCell(row.fullName || ""),
      csvCell(row.email || ""),
      csvCell(row.phone || ""),
      row.createdUserId
        ? "New Account Created"
        : batch.status === "Approved"
          ? "Existing Account (Skipped)"
          : batch.status,
      row.createdUserId || "",
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `student_import_batch_${batch.id}_report.csv`,
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success("CSV report exported successfully.");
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
      toast.error("Please provide a rejection reason (max 500 characters).");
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
        action === "approve"
          ? "Import approved! Accounts created and duplicate emails skipped."
          : "Import rejected. The representative can view your feedback.",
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
      toast.success("Submission cancelled. Email reservations released.");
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
      toast.success("Batch details updated.");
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
        <ErrorState error={{ message: "This import batch does not exist." }} />
      </div>
    );
  }

  if (query.isPending) return <LoadingState label="Loading import details…" />;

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
              {batch.fileName || `Student Import #${batch.id}`}
            </h1>
            <ImportBatchStatusBadge status={batch.status} />
          </div>
          <p className="mt-1 text-[14px] text-ink-muted">
            Submitted by {batch.submittedByName} {fromNow(batch.createdAt)} (
            {formatDateTime(batch.createdAt)}) · Total {batch.totalRecords}{" "}
            students
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            icon={RefreshCw}
            disabled={query.isFetching || busy}
            onClick={() => void reload()}
          >
            {query.isFetching ? "Reloading…" : "Reload"}
          </Button>

          <Button variant="secondary" icon={Download} onClick={exportCsvReport}>
            Export report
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
                Approve import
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
                Reject import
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
              Cancel submission
            </Button>
          )}

          {review && batch.status === "Approved" && (
            <Button
              variant="primary"
              icon={UserPlus}
              disabled={busy || query.isFetching}
              onClick={() => setEnrollModalOpen(true)}
            >
              Enroll into class
            </Button>
          )}
        </div>
      </div>

      {/* Conflict notice */}
      {conflict && (
        <InlineNotice tone="warning" title="Concurrency Conflict Detected">
          This batch was updated by another administrator or background job.
          Please review the refreshed details before proceeding.
        </InlineNotice>
      )}

      {/* Top Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">Total Students</span>
            <Users className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-ink">
            {batch.totalRecords}
          </div>
          <span className="mt-1 block text-[11px] text-ink-subtle">
            Rows submitted in Excel
          </span>
        </div>

        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-5 shadow-xs">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-xs font-semibold">Accounts Created</span>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-emerald-700">
            {batch.status === "Approved" ? createdCount : 0}
          </div>
          <span className="mt-1 block text-[11px] text-emerald-600">
            {batch.status === "Approved"
              ? "New accounts awaiting activation"
              : "Pending review approval"}
          </span>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2 p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">Existing Accounts</span>
            <UserX className="h-4 w-4 text-ink-subtle" />
          </div>
          <div className="mt-2 text-3xl font-extrabold text-ink-muted">
            {batch.status === "Approved" ? skippedCount : 0}
          </div>
          <span className="mt-1 block text-[11px] text-ink-subtle">
            {batch.status === "Approved"
              ? "Preserved & skipped gracefully"
              : "Calculated upon approval"}
          </span>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold">Batch Status</span>
            <Clock className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2.5">
            <ImportBatchStatusBadge status={batch.status} />
          </div>
          <span className="mt-2 block text-[11px] text-ink-subtle">
            {batch.reviewedAt
              ? `Reviewed ${fromNow(batch.reviewedAt)}`
              : "Awaiting Coordinator decision"}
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
                  Import Approved &amp; Accounts Dispatched
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-emerald-800">
                  {skippedCount > 0
                    ? createdCount > 0
                      ? `${createdCount} new student accounts were created with activation emails queued in the outbox. ${skippedCount} students already had active accounts and were safely skipped.`
                      : `All ${skippedCount} students in this batch already have existing accounts in HELIX. No duplicate credentials were generated.`
                    : `All ${createdCount} student accounts were generated. Activation emails with secure 72-hour single-use links have been queued via Outbox.`}
                </p>
                {batch.reviewedAt && (
                  <p className="mt-1 text-[11px] text-emerald-700">
                    Reviewed by{" "}
                    <strong>{batch.reviewedByName || "Coordinator"}</strong> on{" "}
                    {formatDateTime(batch.reviewedAt)}.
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
                Enroll into class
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
                Awaiting Coordinator Approval
              </h3>
              <p className="mt-0.5 text-xs text-amber-800">
                Email addresses in this roster are temporarily reserved.
                Accounts and activation tokens are only generated once approved
                by a Coordinator or Admin.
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
                Import Request Rejected
              </h3>
              <p className="mt-0.5 text-xs text-rose-800">Reviewer feedback:</p>
              <div className="mt-2 rounded-xl border border-rose-200/80 bg-white p-3 text-xs italic text-rose-900 shadow-2xs">
                &ldquo;
                {batch.rejectionReason || "No specific feedback provided."}
                &rdquo;
              </div>
              {batch.reviewedAt && (
                <p className="mt-2 text-[11px] text-rose-700">
                  Reviewed by {batch.reviewedByName || "Coordinator"} on{" "}
                  {formatDateTime(batch.reviewedAt)}.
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
                Submission Cancelled
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                This batch was retracted by the submitter. All reserved email
                slots were released immediately and no student profiles were
                persisted.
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
              Student Roster ({batch.rows.length})
            </h2>
            <p className="text-xs text-ink-muted">
              List of student records parsed from{" "}
              {batch.fileName || "uploaded file"}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {batch.status === "Approved" && (
              <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-2 p-1 text-xs">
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
                  All ({batch.rows.length})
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
                  Created ({createdCount})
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
                  Skipped ({skippedCount})
                </button>
              </div>
            )}

            <div className="relative min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <input
                type="search"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder="Search students…"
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
            emptyTitle="No matching student rows"
            emptyText="Try changing your search terms or filter selection."
            columns={[
              {
                key: "sourceRowNumber",
                label: "Excel Row",
                render: (row) => (
                  <span className="font-mono text-xs font-semibold text-ink-muted">
                    #{row.sourceRowNumber}
                  </span>
                ),
              },
              {
                key: "fullName",
                label: "Student Name",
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
                label: "Email Address",
                render: (row) => (
                  <div className="flex items-center gap-1.5 text-xs text-ink">
                    <span>{row.email}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(row.email)}
                      className="rounded p-1 text-ink-subtle hover:bg-surface-2 hover:text-ink"
                      title="Copy email"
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
                label: "Phone",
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
                      label: "Account Status",
                      render: (row: ImportBatchRow) =>
                        row.createdUserId ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            <span>User #{row.createdUserId}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                            <Ban className="h-3 w-3 text-ink-subtle" />
                            <span>Existing (Skipped)</span>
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
        title="Approve Student Import Batch"
        description="Verify the batch configuration before provisioning student credentials."
        onClose={busy ? undefined : () => setDialog(null)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void decide("approve")}
            >
              {busy ? "Approving batch…" : "Confirm & dispatch accounts"}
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
                You are approving batch <strong>#{batch.id}</strong> (
                {batch.totalRecords} students).
              </p>
              <ul className="mt-2 list-disc pl-4 space-y-1">
                <li>
                  Students who do not yet have an account will be created with
                  the <strong>Student</strong> role.
                </li>
                <li>
                  Activation emails with single-use tokens will be queued into
                  the reliable Transactional Outbox.
                </li>
                <li>
                  Students whose email already exists in the system will be
                  skipped automatically without causing conflict errors.
                </li>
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
                  Update profile information for existing students
                </span>
                <p className="mt-0.5 text-ink-muted">
                  If an email matches an existing student, overwrite their full
                  name and phone number with values from this spreadsheet.
                </p>
              </div>
            </label>
          </div>
        )}
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={dialog === "reject"}
        title="Reject Student Import Request"
        description="Provide feedback to the Hope School representative detailing why this batch cannot be approved."
        onClose={busy ? undefined : () => setDialog(null)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={busy || !reason.trim() || reason.trim().length > 500}
              onClick={() => void decide("reject")}
            >
              {busy ? "Rejecting…" : "Confirm rejection"}
            </Button>
          </>
        }
      >
        {error ? <ImportRequestError error={error} /> : null}
        <div className="space-y-3">
          <Field label="Rejection reason / Feedback" required>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Several students have invalid phone numbers, please verify and re-upload…"
              maxLength={500}
              rows={4}
              disabled={busy}
              className="w-full rounded-xl border border-line bg-white p-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>Quick tags:</span>
              <span>{reason.length}/500</span>
            </div>
          </Field>

          {/* Quick preset chips */}
          <div className="flex flex-wrap gap-1.5">
            {[
              "Incorrect class cohort",
              "Invalid email addresses",
              "Missing full names",
              "Duplicate file submission",
            ].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  setReason((prev) => (prev ? `${prev}. ${tag}` : tag))
                }
                className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:bg-surface hover:text-ink transition-colors"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={dialog === "cancel"}
        title="Cancel Student Submission?"
        description="Cancelling will release all pending email reservations immediately so you can submit a corrected list. This action cannot be undone."
        onClose={busy ? undefined : () => setDialog(null)}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              Keep submission
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void handleCancel()}
            >
              {busy ? "Cancelling…" : "Confirm cancellation"}
            </Button>
          </>
        }
      >
        {error ? <ImportRequestError error={error} /> : null}
        <p className="text-xs text-ink-muted leading-relaxed">
          Are you sure you want to cancel student import batch{" "}
          <strong>#{batch.id}</strong> ({batch.totalRecords} students)? All
          reserved emails will be freed for re-submission.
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
            `Enrolled ${result.enrolledCount} students into ${result.className}! (${result.totalActiveInClass}/${result.classCapacity} seats filled)`,
          );
          void reload();
        }}
      />
    </div>
  );
}
