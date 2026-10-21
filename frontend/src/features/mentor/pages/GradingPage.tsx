import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCheck,
  ChevronRight,
  History,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import {
  Button,
  DataTable,
  Modal,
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
import { classesApi } from "@/features/coordinator/api/classesApi";
import { useAuth } from "@/features/auth/AuthContext";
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
import type { FeedbackMessage } from "@/shared/types/api";

export default function GradingPage() {
  const [params] = useSearchParams();
  // Browser back/forward must not carry a review or return dialog into another queue.
  return (
    <GradingWorkspace
      key={`${params.get("classId") ?? ""}:${params.get("assignmentId") ?? ""}`}
    />
  );
}

function GradingWorkspace() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const assignmentId = searchParams.get("assignmentId") || "";
  const classParam = searchParams.get("classId") || "";
  const validAssignment = positiveId(assignmentId) > 0;
  const [classPage, setClassPage] = useState(1);
  const [classPageSize, setClassPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [classSearch, setClassSearch] = useState("");
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentPageSize, setAssignmentPageSize] =
    useState(DEFAULT_PAGE_SIZE);
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [returning, setReturning] = useState<Submission | null>(null);
  const [historyFor, setHistoryFor] = useState<Submission | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const lock = useRef(false);
  // Resolve legacy assignment-only links before requesting its submission queue.
  const single = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { assignmentId: Number(assignmentId), pageSize: 1 },
        { signal },
      ),
    [assignmentId],
    { enabled: validAssignment },
  );
  const selectedAssignment = single.data?.items.find(
    (item) => item.id === Number(assignmentId),
  );
  const resolvedClassId = selectedAssignment?.classId;
  const classId = positiveId(classParam) || selectedAssignment?.classId || 0;
  const invalidSelection = Boolean(
    (assignmentId && !validAssignment) ||
      (classParam && !positiveId(classParam)),
  );
  const classMismatch = Boolean(
    selectedAssignment &&
      classParam &&
      selectedAssignment.classId !== positiveId(classParam),
  );
  const queueEnabled = Boolean(
    selectedAssignment && !single.error && !invalidSelection && !classMismatch,
  );
  const classes = useApiResource(
    (signal) =>
      classesApi.list(
        {
          mentorId: user?.id,
          search: classSearch.trim() || undefined,
          pageNumber: classPage,
          pageSize: classPageSize,
        },
        { signal },
      ),
    [user?.id, classSearch, classPage, classPageSize],
    {
      enabled:
        !classId && !assignmentId && !invalidSelection && Boolean(user?.id),
    },
  );
  const classDetail = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
    { enabled: classId > 0 && !assignmentId && !invalidSelection },
  );
  const selectedClass =
    classDetail.data ??
    pageItems(classes.data).find((item) => item.id === classId);
  const className =
    selectedAssignment?.className || selectedClass?.name || "Class";
  useEffect(() => {
    if (resolvedClassId && !classParam)
      setSearchParams(
        (params) => {
          const next = new URLSearchParams(params);
          next.set("classId", String(resolvedClassId));
          return next;
        },
        { replace: true },
      );
  }, [resolvedClassId, classParam, setSearchParams]);
  function selectClass(id?: number) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("assignmentId");
      if (id) next.set("classId", String(id));
      else next.delete("classId");
      return next;
    });
    setAssignmentSearch("");
    setAssignmentPage(1);
    setPageNumber(1);
    setSelectedId(null);
    setNotice(null);
  }
  function selectAssignment(id: number) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.set("classId", String(classId));
      next.set("assignmentId", String(id));
      return next;
    });
    setPageNumber(1);
    setSelectedId(null);
    setNotice(null);
  }
  const assignments = useApiResource(
    (signal) =>
      assignmentsApi.list(
        {
          classId,
          pageNumber: assignmentPage,
          pageSize: assignmentPageSize,
          search: assignmentSearch.trim() || undefined,
        },
        { signal },
      ),
    [classId, assignmentPage, assignmentPageSize, assignmentSearch],
    { enabled: classId > 0 && !assignmentId && !invalidSelection },
  );
  const submissions = useApiResource(
    (signal) =>
      submissionsApi.list(
        { assignmentId: Number(assignmentId), pageNumber, pageSize },
        { signal },
      ),
    [assignmentId, queueEnabled, pageNumber, pageSize],
    { enabled: queueEnabled },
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
  if (classes.data && classPage > pageCount(classes.data))
    setClassPage(pageCount(classes.data));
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
      single.reload();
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
      canReview={queueEnabled}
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
    <div className="flex min-h-[calc(100dvh-170px)] min-w-0 flex-col gap-5">
      <header className="flex items-start justify-between gap-4 border-b border-line/60 pb-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-ink">Grading</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {assignmentId
              ? "Review submissions, save grades, and return results to students."
              : classId
                ? "Choose an assignment to review student work."
                : "Choose a class, then an assignment to start grading."}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          disabled={
            busy ||
            (assignmentId
              ? single.loading || single.refreshing || submissions.refreshing
              : classId
                ? classDetail.loading ||
                  classDetail.refreshing ||
                  assignments.refreshing
                : classes.loading || classes.refreshing) ||
            invalidSelection ||
            classMismatch
          }
          onClick={() => {
            if (assignmentId) {
              single.reload();
              if (queueEnabled) submissions.reload();
            } else if (classId) {
              classDetail.reload();
              assignments.reload();
            } else classes.reload();
          }}
        >
          Refresh
        </Button>
      </header>
      {(classId > 0 || assignmentId || invalidSelection) && (
        <nav
          aria-label="Grading navigation"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => selectClass()}
            className="min-h-9 rounded-lg font-medium text-brand-800 hover:underline disabled:opacity-50"
          >
            Classes
          </button>
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-ink-muted"
          />
          {assignmentId &&
          !invalidSelection &&
          !classMismatch &&
          classId > 0 ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => selectClass(classId)}
                className="min-h-9 max-w-full break-words rounded-lg font-medium text-brand-800 hover:underline disabled:opacity-50 [overflow-wrap:anywhere]"
              >
                {className}
              </button>
              <ChevronRight
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-ink-muted"
              />
              <span aria-current="page" className="font-medium text-ink">
                Submissions
              </span>
            </>
          ) : (
            <span
              aria-current="page"
              className="min-w-0 break-words font-medium text-ink [overflow-wrap:anywhere]"
            >
              {invalidSelection || classMismatch
                ? "Invalid selection"
                : className}
            </span>
          )}
        </nav>
      )}
      {!assignmentId && invalidSelection ? (
        <EmptyState
          title="Invalid class"
          description="Choose a class from your grading workspace."
        />
      ) : (
        !assignmentId && (
          <>
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <h2 className="text-base font-semibold text-ink">
                {classId ? "Assignments" : "Your classes"}
                {(classId ? assignments.data : classes.data) && (
                  <span className="ml-2 rounded-md border border-brand-200/70 bg-brand-50 px-2 py-0.5 text-xs text-brand-800">
                    {classId
                      ? assignments.data?.totalCount
                      : classes.data?.totalCount}
                  </span>
                )}
              </h2>
              <div className="relative w-full sm:max-w-xs">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                />
                <input
                  type="search"
                  aria-label={classId ? "Search assignments" : "Search classes"}
                  placeholder={
                    classId ? "Search assignments…" : "Search classes…"
                  }
                  className="h-10 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-sm text-ink placeholder:text-ink-muted placeholder:opacity-100"
                  value={classId ? assignmentSearch : classSearch}
                  maxLength={200}
                  onChange={(event) => {
                    if (classId) {
                      setAssignmentSearch(event.target.value);
                      setAssignmentPage(1);
                    } else {
                      setClassSearch(event.target.value);
                      setClassPage(1);
                    }
                  }}
                />
              </div>
            </div>
            <div className="flex-1">
              {classId ? (
                classDetail.error ? (
                  <ErrorState
                    error={classDetail.error}
                    onRetry={classDetail.reload}
                  />
                ) : classDetail.loading || assignments.loading ? (
                  <SkeletonState />
                ) : assignments.error ? (
                  <ErrorState
                    error={assignments.error}
                    onRetry={assignments.reload}
                  />
                ) : !pageItems(assignments.data).length ? (
                  <EmptyState
                    title={
                      assignmentSearch.trim()
                        ? "No matching assignments"
                        : "No assignments yet"
                    }
                    description={
                      assignmentSearch.trim()
                        ? "Try another assignment title in this class."
                        : "Assignments for this class will appear here when they are created."
                    }
                  />
                ) : (
                  <ul
                    aria-label="Class assignments"
                    className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
                  >
                    {pageItems(assignments.data).map((item) => (
                      <li
                        key={item.id}
                        className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-md border border-brand-200/70 bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-800">
                            {item.skillAreaName || "Assignment"}
                          </span>
                          <StatusBadge status={item.status} />
                        </div>
                        <h3 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                          {item.title}
                        </h3>
                        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
                          <dt className="text-ink-muted">Deadline</dt>
                          <dd className="text-right font-medium text-ink">
                            {formatDateTime(item.deadline)}
                          </dd>
                          <dt className="text-ink-muted">Max score</dt>
                          <dd className="text-right font-medium tabular-nums text-ink">
                            {item.maxScore} points
                          </dd>
                        </dl>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                          {item.submissionCount !== undefined && (
                            <span>{item.submissionCount} submitted</span>
                          )}
                          {item.pendingGradingCount !== undefined && (
                            <span
                              className={
                                item.pendingGradingCount > 0
                                  ? "font-semibold text-brand-700"
                                  : ""
                              }
                            >
                              {item.pendingGradingCount} awaiting grading
                            </span>
                          )}
                        </div>
                        <div className="mt-auto flex justify-end border-t border-line pt-3">
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={ArrowRight}
                            disabled={item.status === "Draft"}
                            onClick={() => selectAssignment(item.id)}
                          >
                            {item.status === "Draft"
                              ? "Not published"
                              : "View submissions"}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : classes.loading ? (
                <SkeletonState />
              ) : classes.error ? (
                <ErrorState error={classes.error} onRetry={classes.reload} />
              ) : !pageItems(classes.data).length ? (
                <EmptyState
                  title={
                    classSearch.trim()
                      ? "No matching classes"
                      : "No assigned classes"
                  }
                  description={
                    classSearch.trim()
                      ? "Try another class or course name."
                      : "Classes assigned to your mentor account will appear here."
                  }
                />
              ) : (
                <ul
                  aria-label="Grading classes"
                  className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
                >
                  {pageItems(classes.data).map((item) => (
                    <li
                      key={item.id}
                      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                          <BookOpen aria-hidden="true" className="h-4 w-4" />
                        </span>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                          {item.name}
                        </h3>
                        <p className="mt-1 break-words text-sm text-ink-muted [overflow-wrap:anywhere]">
                          {[item.courseName, item.programName]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <p className="flex items-center gap-2 text-sm text-ink-muted">
                        <Users
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0"
                        />
                        {item.activeEnrollmentsCount} / {item.capacity} students
                      </p>
                      <div className="mt-auto flex justify-end border-t border-line pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={ArrowRight}
                          onClick={() => selectClass(item.id)}
                        >
                          View assignments
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {!(classId
              ? assignments.error || classDetail.error
              : classes.error) && (
              <Pagination
                disabled={classId ? assignments.loading : classes.loading}
                page={classId ? assignmentPage : classPage}
                totalPages={
                  classId
                    ? pageCount(assignments.data)
                    : pageCount(classes.data)
                }
                totalCount={
                  classId
                    ? assignments.data?.totalCount
                    : classes.data?.totalCount
                }
                pageSize={classId ? assignmentPageSize : classPageSize}
                onChange={classId ? setAssignmentPage : setClassPage}
                onPageSizeChange={(size) => {
                  if (classId) {
                    setAssignmentPageSize(size);
                    setAssignmentPage(1);
                  } else {
                    setClassPageSize(size);
                    setClassPage(1);
                  }
                }}
              />
            )}
          </>
        )
      )}
      {assignmentId && (
        <section
          aria-label="Submission queue"
          className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white"
        >
          {queueEnabled && selectedAssignment && (
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
              <div className="min-w-0 space-y-1">
                <h2 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                  {selectedAssignment.title}
                </h2>
                <p className="text-sm text-ink-muted">
                  Due {formatDateTime(selectedAssignment.deadline)} ·{" "}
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
          {invalidSelection || classMismatch ? (
            <EmptyState
              title="Invalid assignment selection"
              description="Return to Classes and choose an assignment in the correct class."
            />
          ) : single.error ? (
            <ErrorState error={single.error} onRetry={single.reload} />
          ) : single.loading ? (
            <SkeletonState />
          ) : !selectedAssignment ? (
            <EmptyState
              title="Assignment not found"
              description="This assignment is unavailable. Return to Classes to choose another assignment."
            />
          ) : submissions.loading ? (
            <SkeletonState />
          ) : submissions.error ? (
            <ErrorState
              error={submissions.error}
              onRetry={submissions.reload}
            />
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
              {(submissions.data?.totalCount ?? 0) > 10 && (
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
      )}
      {selectedId !== null && queueEnabled && selectedAssignment && (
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
            single.reload();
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
function positiveId(value: string) {
  const id = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(id) && id > 0 ? id : 0;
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
