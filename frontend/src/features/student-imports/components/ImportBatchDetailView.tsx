import { useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Field,
  InlineNotice,
  Modal,
  PageHeader,
  buttonClassName,
} from "@/components/ui";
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
import { formatDateTime } from "@/shared/utils/date";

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
  const actionInFlight = useRef(false);
  const state = location.state as { importListSearch?: unknown } | null;
  const listSearch =
    typeof state?.importListSearch === "string" &&
    state.importListSearch.startsWith("?")
      ? state.importListSearch
      : "";
  const back = (
    <Link
      to={`${basePath}${listSearch}`}
      className={buttonClassName({ variant: "secondary" })}
    >
      Back to imports
    </Link>
  );

  async function decide(action: "approve" | "reject") {
    const batch = query.data;
    if (
      !batch ||
      batch.status !== "Pending" ||
      actionInFlight.current ||
      conflict
    )
      return;
    if (action === "reject" && (!reason.trim() || reason.trim().length > 500))
      return;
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
          ? "Import approved. Accounts created and duplicate emails skipped."
          : "Import rejected. The representative can view your reason.",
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
    }
  }

  if (!Number.isSafeInteger(id) || id < 1)
    return (
      <div className="space-y-4">
        {back}
        <ErrorState error={{ message: "This import batch does not exist." }} />
      </div>
    );
  if (query.isPending) return <LoadingState label="Loading import details…" />;
  if (query.isError)
    return (
      <div className="space-y-4">
        {back}
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  const batch = query.data;
  const busy = mutation.isPending || cancelMutation.isPending;
  const createdCount =
    batch?.rows.filter((row) => row.createdUserId != null).length ?? 0;
  const skippedCount = (batch?.rows.length ?? 0) - createdCount;
  const enrollableCount =
    createdCount > 0 ? createdCount : (batch?.totalRecords ?? 0);

  return (
    <div className="space-y-5">
      {back}
      <PageHeader
        eyebrow={`IMPORT #${batch.id}`}
        title={batch.fileName || `Student import #${batch.id}`}
        badge={<ImportBatchStatusBadge status={batch.status} />}
        description={`${batch.totalRecords} students · Submitted by ${batch.submittedByName} on ${formatDateTime(batch.createdAt)}`}
      />
      {error && !dialog ? <ImportRequestError error={error} /> : null}
      {conflict && (
        <InlineNotice tone="warning" title="Review could not be completed">
          This batch or its student data changed. Read the latest details and
          resolve the reported conflict before trying again.
        </InlineNotice>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={query.isFetching || busy}
          onClick={() => void reload()}
        >
          Reload latest details
        </Button>
        {review && batch.status === "Pending" && (
          <>
            <Button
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
            disabled={busy || query.isFetching}
            onClick={() => setEnrollModalOpen(true)}
          >
            <UserPlus className="mr-1.5 h-4 w-4" />
            Enroll into class
          </Button>
        )}
      </div>
      {batch.status === "Pending" && (
        <InlineNotice title="Awaiting review">
          No student accounts have been created from this batch. The submitted
          list is read-only.
        </InlineNotice>
      )}
      {batch.status === "Approved" && (
        <InlineNotice tone="success" title="Import approved">
          {skippedCount > 0
            ? createdCount > 0
              ? `${createdCount} new student accounts were created awaiting activation. ${skippedCount} students already had existing accounts and were skipped.`
              : `All ${skippedCount} students in this batch already have existing accounts in the system. No duplicate accounts were created.`
            : `All ${createdCount} student accounts were created awaiting activation. Students must activate their accounts; enrollment and class placement are handled separately by the Coordinator.`}
        </InlineNotice>
      )}
      {batch.reviewedAt && (
        <p className="text-sm text-ink-muted">
          Reviewed by {batch.reviewedByName || "a reviewer"} on{" "}
          {formatDateTime(batch.reviewedAt)}.
        </p>
      )}
      {batch.status === "Rejected" && (
        <InlineNotice tone="danger" title="Reason for rejection">
          {batch.rejectionReason || "No reason was provided."}
        </InlineNotice>
      )}
      {batch.status === "Cancelled" && (
        <InlineNotice title="Submission cancelled">
          This submission was cancelled by the representative. All pending email
          reservations were released and no student accounts were created.
        </InlineNotice>
      )}
      {!review &&
        (batch.status === "Rejected" || batch.status === "Cancelled") && (
          <Link className={buttonClassName()} to="/hope-school/import">
            Upload a new list
          </Link>
        )}
      <section
        className="max-h-[32rem] overflow-auto rounded-xl border border-line bg-white"
        aria-label="Submitted students"
      >
        <DataTable
          rows={batch.rows}
          rowKey="id"
          columns={[
            { key: "sourceRowNumber", label: "Excel row" },
            { key: "fullName", label: "Full name" },
            { key: "email", label: "Email" },
            { key: "phone", label: "Phone", render: (row) => row.phone || "—" },
            ...(batch.status === "Approved"
              ? [
                  {
                    key: "createdUserId",
                    label: "Account status",
                    render: (row: ImportBatchRow) =>
                      row.createdUserId ? (
                        <span className="font-mono text-xs">
                          Account #{row.createdUserId}
                        </span>
                      ) : (
                        <Badge tone="neutral">Existing account (Skipped)</Badge>
                      ),
                  },
                ]
              : []),
          ]}
        />
      </section>
      <Modal
        open={dialog === "approve"}
        title="Approve this student import?"
        description="New accounts will be created for students not yet registered. Any student whose email already exists in the system will be skipped gracefully."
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
            <Button disabled={busy} onClick={() => void decide("approve")}>
              {busy ? "Approving…" : "Confirm approval"}
            </Button>
          </>
        }
      >
        {error ? (
          <ImportRequestError error={error} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-muted">
              Approve the submitted list of {batch.totalRecords} students.
              Duplicate emails will be automatically skipped without causing
              conflicts.
            </p>
            <label className="flex items-center gap-2 cursor-pointer text-sm text-ink">
              <input
                type="checkbox"
                checked={updateExistingProfiles}
                onChange={(e) => setUpdateExistingProfiles(e.target.checked)}
                disabled={busy}
                className="h-4 w-4 rounded border-line text-brand-primary focus:ring-brand-primary"
              />
              <span>Update profile info (phone/name) for students with existing accounts</span>
            </label>
          </div>
        )}
      </Modal>
      <Modal
        open={dialog === "reject"}
        title="Reject student import"
        description="Explain what the representative needs to correct. The submitted batch will remain in history."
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
        <Field
          label="Rejection reason"
          required
          hint={`${reason.length}/500 characters`}
        >
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            rows={5}
            disabled={busy}
            className="w-full rounded-md border border-line bg-white p-3 text-sm text-ink"
          />
        </Field>
      </Modal>
      <Modal
        open={dialog === "cancel"}
        title="Cancel this student submission?"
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
        <p className="text-sm text-ink-muted">
          Are you sure you want to cancel import #{batch.id} ({batch.totalRecords}{" "}
          students)?
        </p>
      </Modal>
      <BatchEnrollModal
        open={enrollModalOpen}
        onClose={() => setEnrollModalOpen(false)}
        batchId={batch.id}
        studentCount={enrollableCount}
        onSuccess={(result) => {
          toast.success(
            `Successfully enrolled ${result.enrolledCount} students into ${result.className}! (${result.totalActiveInClass}/${result.classCapacity} seats filled)`
          );
          void reload();
        }}
      />
    </div>
  );
}
