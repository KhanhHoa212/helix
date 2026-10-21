import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { CheckCheck, History, RefreshCw } from "lucide-react";
import {
  Button,
  DataTable,
  Field,
  Modal,
  PageHeader,
  StatusBadge,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import SubmissionReviewModal from "@/features/mentor/components/SubmissionReviewModal";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { gradesApi } from "@/features/grades/api/gradesApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDateTime } from "@/shared/utils/date";
import type { Submission } from "@/features/submissions/types";
import type { FeedbackMessage, PagedResponse } from "@/shared/types/api";

export default function GradingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const assignmentId = searchParams.get("assignmentId") || "";
  const validAssignment =
    /^\d+$/.test(assignmentId) && Number(assignmentId) > 0;
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [returning, setReturning] = useState<Submission | null>(null);
  const [historyFor, setHistoryFor] = useState<Submission | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const lock = useRef(false);
  const assignments = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { pageNumber: assignmentPage, pageSize: 20, search: assignmentSearch },
        { signal },
      ),
    [assignmentPage, assignmentSearch],
  );
  const selectedFromList = pageItems(assignments.data).find(
    (item) => String(item.id) === assignmentId,
  );
  const single = useApiResource(
    (signal) =>
      validAssignment && !selectedFromList
        ? assignmentsApi.list(
            { assignmentId: Number(assignmentId), pageSize: 1 },
            { signal },
          )
        : Promise.resolve(null),
    [assignmentId, Boolean(selectedFromList)],
  );
  const selectedAssignment = selectedFromList ?? single.data?.items?.[0];
  const submissions = useApiResource(
    (signal) =>
      validAssignment
        ? submissionsApi.list(
            { assignmentId: Number(assignmentId), pageNumber, pageSize },
            { signal },
          )
        : Promise.resolve<PagedResponse<Submission>>({
            items: [],
            pageNumber: 1,
            pageSize,
            totalCount: 0,
            totalPages: 1,
          }),
    [assignmentId, pageNumber, pageSize],
  );
  const history = useQuery({
    queryKey: ["grading-history", historyFor?.id],
    enabled: Boolean(historyFor),
    queryFn: ({ signal }) => gradesApi.history(historyFor!.id, { signal }),
    staleTime: 0,
    gcTime: 0,
  });
  if (assignments.data && assignmentPage > pageCount(assignments.data))
    setAssignmentPage(pageCount(assignments.data));
  if (submissions.data && pageNumber > pageCount(submissions.data))
    setPageNumber(pageCount(submissions.data));
  async function prepareReturn(row: Submission) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const latest = await submissionsApi.get(row.id);
      if (latest.status !== "Graded")
        throw new Error(
          "This submission is no longer awaiting release. Refresh the list.",
        );
      setReturning(latest);
    } catch (failure) {
      setNotice({ tone: "danger", text: normalizeApiError(failure).message });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function returnResult() {
    if (!returning || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await gradesApi.returnResult(returning.id, returning.updatedAt);
      setReturning(null);
      setNotice({ tone: "success", text: "Result returned to the student." });
      submissions.reload();
      assignments.reload();
    } catch (failure) {
      setNotice({ tone: "danger", text: normalizeApiError(failure).message });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const renderActions = (row: Submission) => (
    <SubmissionActions
      row={row}
      disabled={busy}
      canReview={Boolean(selectedAssignment)}
      onReview={() => {
        setSelectedId(row.id);
        setNotice(null);
      }}
      onHistory={() => setHistoryFor(row)}
      onReturn={() => void prepareReturn(row)}
    />
  );
  const columns: DataTableColumn<Submission>[] = [
    {
      key: "studentName",
      label: "Student",
      render: (row) => (
        <span className="font-semibold text-ink">{row.studentName}</span>
      ),
    },
    { key: "attemptNumber", label: "Attempt" },
    {
      key: "submittedAt",
      label: "Submitted",
      render: (row) => (
        <span className="whitespace-nowrap">
          {formatDateTime(row.submittedAt) || "Not submitted"}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "score",
      label: "Score",
      render: (row) =>
        row.currentGrade ? (
          <span className="font-semibold tabular-nums text-ink">
            {row.currentGrade.score} / {selectedAssignment?.maxScore ?? "—"}
          </span>
        ) : (
          "Not graded"
        ),
    },
    { key: "actions", label: "Actions", render: renderActions },
  ];
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="TEACHING WORKSPACE"
        title="Grading"
        description="Review student work, save a grade, then return the result when it is ready."
        actions={
          <Button
            variant="secondary"
            icon={RefreshCw}
            disabled={busy || submissions.refreshing}
            onClick={() => {
              submissions.reload();
              assignments.reload();
            }}
          >
            Refresh
          </Button>
        }
      />
      <section
        aria-label="Assignment selection"
        className="space-y-4 rounded-xl border border-line bg-white p-4 sm:p-5"
      >
        <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Field label="Search assignments">
            <input
              type="search"
              value={assignmentSearch}
              maxLength={200}
              onChange={(event) => {
                setAssignmentSearch(event.target.value);
                setAssignmentPage(1);
              }}
            />
          </Field>
          <Field label="Assignment">
            <select
              value={assignmentId}
              disabled={assignments.loading || busy}
              onChange={(event) => {
                setSearchParams((params) => {
                  const next = new URLSearchParams(params);
                  if (event.target.value)
                    next.set("assignmentId", event.target.value);
                  else next.delete("assignmentId");
                  return next;
                });
                setPageNumber(1);
                setNotice(null);
              }}
            >
              <option value="">Select an assignment</option>
              {selectedAssignment &&
                !pageItems(assignments.data).some(
                  (item) => item.id === selectedAssignment.id,
                ) && (
                  <option value={selectedAssignment.id}>
                    {selectedAssignment.className} · {selectedAssignment.title}
                  </option>
                )}
              {pageItems(assignments.data).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.className} · {item.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {assignments.error && (
          <ErrorState error={assignments.error} onRetry={assignments.reload} />
        )}
        {pageCount(assignments.data) > 1 && (
          <Pagination
            disabled={assignments.loading || Boolean(assignments.error)}
            page={assignmentPage}
            totalPages={pageCount(assignments.data)}
            totalCount={assignments.data?.totalCount}
            pageSize={20}
            onChange={setAssignmentPage}
          />
        )}
      </section>
      <section
        aria-label="Submission queue"
        className="min-w-0 overflow-hidden rounded-xl border border-line bg-white"
      >
        {selectedAssignment && (
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
            <div className="min-w-0 space-y-1">
              <h2 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                {selectedAssignment.title}
              </h2>
              <p className="text-sm text-ink-muted">
                {selectedAssignment.className} · Due{" "}
                {formatDateTime(selectedAssignment.deadline)} ·{" "}
                {selectedAssignment.maxScore} points
              </p>
            </div>
            <span className="text-sm text-ink-muted">
              {submissions.data?.totalCount ?? "—"}{" "}
              {submissions.data?.totalCount === 1
                ? "submission"
                : "submissions"}
            </span>
          </div>
        )}
        {!assignmentId ? (
          <EmptyState
            title="Select an assignment to start reviewing"
            description="Choose an assignment above to see its student submissions."
          />
        ) : !validAssignment ? (
          <EmptyState
            title="Invalid assignment"
            description="Select an assignment from the list above."
          />
        ) : single.error ? (
          <ErrorState error={single.error} onRetry={single.reload} />
        ) : submissions.loading || (single.loading && !selectedAssignment) ? (
          <SkeletonState />
        ) : submissions.error ? (
          <ErrorState error={submissions.error} onRetry={submissions.reload} />
        ) : (
          <>
            <div className="hidden lg:block">
              <DataTable
                columns={columns}
                rows={pageItems(submissions.data)}
                emptyTitle="No submissions yet"
              />
            </div>
            <div className="lg:hidden">
              {pageItems(submissions.data).length ? (
                <ul className="divide-y divide-line">
                  {pageItems(submissions.data).map((row) => (
                    <li key={row.id} className="min-w-0 space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 break-words text-sm font-semibold text-ink [overflow-wrap:anywhere]">
                          {row.studentName}
                        </p>
                        <StatusBadge status={row.status} />
                      </div>
                      <p className="text-xs text-ink-muted">
                        Attempt {row.attemptNumber} ·{" "}
                        {formatDateTime(row.submittedAt) || "Not submitted"}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm font-medium tabular-nums text-ink">
                          {row.currentGrade
                            ? `${row.currentGrade.score} / ${selectedAssignment?.maxScore ?? "—"}`
                            : "Not graded"}
                        </p>
                        {renderActions(row)}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No submissions yet" />
              )}
            </div>
            {Boolean(submissions.data?.totalCount) && (
              <div className="border-t border-line px-4 pb-4 sm:px-5">
                <Pagination
                  page={pageNumber}
                  totalPages={pageCount(submissions.data)}
                  totalCount={submissions.data?.totalCount}
                  pageSize={pageSize}
                  onChange={setPageNumber}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPageNumber(1);
                  }}
                />
              </div>
            )}
          </>
        )}
      </section>
      {selectedId !== null && selectedAssignment && (
        <SubmissionReviewModal
          submissionId={selectedId}
          assignment={selectedAssignment}
          onClose={() => setSelectedId(null)}
          onSaved={(wasReturned) => {
            setSelectedId(null);
            setNotice({
              tone: "success",
              text: wasReturned
                ? "Grade corrected. The student can view the updated result."
                : "Grade saved. Return the result when you are ready to share it with the student.",
            });
            submissions.reload();
            assignments.reload();
          }}
        />
      )}
      <Modal
        open={Boolean(historyFor)}
        onClose={() => setHistoryFor(null)}
        title="Grade history"
        description={
          historyFor
            ? `${historyFor.studentName} · Attempt ${historyFor.attemptNumber}`
            : undefined
        }
        footer={
          <Button variant="secondary" onClick={() => setHistoryFor(null)}>
            Close
          </Button>
        }
      >
        {history.isPending ? (
          <SkeletonState />
        ) : history.error ? (
          <ErrorState
            error={normalizeApiError(history.error)}
            onRetry={() => void history.refetch()}
          />
        ) : !history.data?.length ? (
          <EmptyState title="No grade history" />
        ) : (
          <div className="space-y-3">
            {history.data.map((item) => (
              <article
                key={item.id}
                className="space-y-2 rounded-xl border border-line p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-base text-ink">
                    {item.score} points
                  </strong>
                  {item.isCurrent && (
                    <span className="text-xs font-medium text-brand-700">
                      Current grade
                    </span>
                  )}
                </div>
                <p className="text-xs text-ink-muted">
                  {formatDateTime(item.gradedAt)}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-ink [overflow-wrap:anywhere]">
                  {item.feedback}
                </p>
                {item.changeReason && (
                  <p className="break-words text-sm text-ink-muted [overflow-wrap:anywhere]">
                    Reason: {item.changeReason}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={Boolean(returning)}
        title="Return result?"
        description={`The student will be able to view the grade and feedback.${returning?.currentGrade ? ` Score: ${returning.currentGrade.score} / ${selectedAssignment?.maxScore ?? "—"}.` : ""}`}
        confirmLabel="Return result"
        tone="primary"
        busy={busy}
        onCancel={() => setReturning(null)}
        onConfirm={() => void returnResult()}
      />
      {notice && (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      )}
    </div>
  );
}
function SubmissionActions({
  row,
  disabled,
  canReview,
  onReview,
  onHistory,
  onReturn,
}: {
  row: Submission;
  disabled: boolean;
  canReview: boolean;
  onReview: () => void;
  onHistory: () => void;
  onReturn: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="secondary"
        disabled={disabled || !canReview}
        onClick={onReview}
      >
        Review & grade
      </Button>
      <ActionMenu
        items={[
          {
            label: "Grade history",
            icon: History,
            onSelect: onHistory,
            disabled,
          },
          ...(row.status === "Graded"
            ? [
                {
                  label: "Return result",
                  icon: CheckCheck,
                  onSelect: onReturn,
                  disabled,
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
