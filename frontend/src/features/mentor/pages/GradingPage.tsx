import { AssignmentAnalyticsPanel } from "@/features/assignments/components/AssignmentAnalyticsPanel";
import {
  MentorNotice,
  mentorText,
  mentorMessage,
  mentorStatus,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCheck,
  ChevronRight,
  History,
  RefreshCw,
  Users,
  CheckCircle2,
} from "lucide-react";
import {
  Button,
  DataTable,
  Modal,
  SearchField,
  StatusBadge,
  Field,
  fieldControlClassName,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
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
import type {
  Submission,
  SubmissionStatus,
} from "@/features/submissions/types";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";

export default function GradingPage() {
  useTranslation("mentor");
  const [params] = useSearchParams();
  // Browser back/forward must not carry a review or return dialog into another queue.
  return (
    <GradingWorkspace
      key={`${params.get("classId") ?? ""}:${params.get("assignmentId") ?? ""}`}
    />
  );
}

function GradingWorkspace() {
  useTranslation("mentor");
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
  const [queueSearch, setQueueSearch] = useState("");
  const [analyticsRevision, setAnalyticsRevision] = useState(0);
  const [queueStatus, setQueueStatus] = useState<SubmissionStatus | "">("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const navigate = useNavigate();
  // Links from the class workspace open one student's work and lead back to that class.
  const returnParam = searchParams.get("returnTo") ?? "";
  const returnTo =
    returnParam.startsWith("/mentor/") && !returnParam.startsWith("//")
      ? returnParam
      : null;
  const linkedSubmissionId = positiveId(searchParams.get("submissionId") || "");
  const openedLinkedSubmission = useRef(false);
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
    selectedAssignment?.className || selectedClass?.name || mentorText("class");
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
        {
          assignmentId: Number(assignmentId),
          pageNumber,
          pageSize,
          search: queueSearch.trim() || undefined,
          status: queueStatus || undefined,
          latestOnly: true,
        },
        { signal },
      ),
    [
      assignmentId,
      queueEnabled,
      pageNumber,
      pageSize,
      queueSearch,
      queueStatus,
    ],
    { enabled: queueEnabled && queueStatus !== "NotSubmitted" },
  );
  const missing = useApiResource(
    (signal) =>
      submissionsApi.missing(
        {
          assignmentId: Number(assignmentId),
          pageNumber,
          pageSize,
          search: queueSearch.trim() || undefined,
        },
        { signal },
      ),
    [
      assignmentId,
      queueEnabled,
      pageNumber,
      pageSize,
      queueSearch,
      queueStatus,
    ],
    { enabled: queueEnabled && queueStatus === "NotSubmitted" },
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
          mentorText("thisSubmissionIsNoLongerAwaitingReleaseRefreshTheList"),
        );
      setReturning(latest);
    } catch (failure) {
      setNotice({ tone: "danger", text: normalizeApiError(failure) });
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
      setNotice({
        tone: "success",
        text: mentorMessage("resultReturnedToTheStudent"),
      });
      submissions.reload();
      single.reload();
      setAnalyticsRevision((value) => value + 1);
    } catch (failure) {
      setNotice({ tone: "danger", text: normalizeApiError(failure) });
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
      label: mentorText("student"),
      render: (row) => (
        <span className="font-semibold text-ink">{row.studentName}</span>
      ),
    },
    { key: "attemptNumber", label: mentorText("attempt") },
    {
      key: "submittedAt",
      label: mentorText("submitted"),
      render: (row) => (
        <span className="whitespace-nowrap">
          {formatDateTime(row.submittedAt) || mentorText("notSubmitted")}
        </span>
      ),
    },
    {
      key: "status",
      label: mentorText("status"),
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "score",
      label: mentorText("score"),
      render: (row) =>
        row.currentGrade ? (
          <span className="font-semibold tabular-nums text-ink">
            {row.currentGrade.score} / {selectedAssignment?.maxScore ?? "—"}
          </span>
        ) : (
          mentorText("notGraded")
        ),
    },
    { key: "actions", label: mentorText("actions"), render: renderActions },
  ];
  useEffect(() => {
    if (!queueEnabled || !linkedSubmissionId || openedLinkedSubmission.current)
      return;
    openedLinkedSubmission.current = true;
    setSelectedId(linkedSubmissionId);
  }, [queueEnabled, linkedSubmissionId]);
  return (
    <div className="flex min-h-[calc(100dvh-170px)] min-w-0 flex-col gap-5">
      <WorkspacePageHeader
        title={mentorText("grading")}
        actions={
          <>
            {returnTo && (
              <Button
                variant="secondary"
                size="sm"
                icon={ArrowLeft}
                onClick={() => navigate(returnTo)}
              >
                {mentorText("backToClass")}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              disabled={
                busy ||
                (assignmentId
                  ? single.loading ||
                    single.refreshing ||
                    submissions.refreshing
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
              {mentorText("refresh")}
            </Button>
          </>
        }
      />
      {(classId > 0 || assignmentId || invalidSelection) && (
        <nav
          aria-label={mentorText("gradingNavigation")}
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => selectClass()}
            className="min-h-9 rounded-lg font-medium text-brand-800 hover:underline disabled:opacity-50"
          >
            {mentorText("classes")}{" "}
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
                {mentorText("submissions")}{" "}
              </span>
            </>
          ) : (
            <span
              aria-current="page"
              className="min-w-0 break-words font-medium text-ink [overflow-wrap:anywhere]"
            >
              {invalidSelection || classMismatch
                ? mentorText("invalidSelection")
                : className}
            </span>
          )}
        </nav>
      )}
      {!assignmentId && invalidSelection ? (
        <EmptyState
          title={mentorText("invalidClass")}
          description={mentorText("chooseAClassFromYourGradingWorkspace")}
        />
      ) : (
        !assignmentId && (
          <>
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <h2 className="text-base font-semibold text-ink">
                {classId
                  ? mentorText("assignments")
                  : mentorText("yourClasses")}
                {(classId ? assignments.data : classes.data) && (
                  <span className="ml-2 rounded-md border border-brand-200/70 bg-brand-50 px-2 py-0.5 text-xs text-brand-800">
                    {classId
                      ? assignments.data?.totalCount
                      : classes.data?.totalCount}
                  </span>
                )}
              </h2>
              <div className="w-full sm:max-w-xs">
                <SearchField
                  aria-label={
                    classId
                      ? mentorText("searchAssignments2")
                      : mentorText("searchClasses")
                  }
                  placeholder={
                    classId
                      ? mentorText("searchAssignments")
                      : mentorText("searchClasses2")
                  }
                  value={classId ? assignmentSearch : classSearch}
                  onChange={(value) => {
                    if (classId) {
                      setAssignmentSearch(value);
                      setAssignmentPage(1);
                    } else {
                      setClassSearch(value);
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
                        ? mentorText("noMatchingAssignments")
                        : mentorText("noAssignmentsYet")
                    }
                    description={
                      assignmentSearch.trim()
                        ? mentorText("tryAnotherAssignmentTitleInThisClass")
                        : mentorText(
                            "assignmentsForThisClassWillAppearHereWhenTheyAreCreated",
                          )
                    }
                  />
                ) : (
                  <ul
                    aria-label={mentorText("classAssignments2")}
                    className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
                  >
                    {pageItems(assignments.data).map((item) => (
                      <li
                        key={item.id}
                        className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-300"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-md border border-brand-200/70 bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-800">
                            {item.skillAreaName || mentorText("assignment")}
                          </span>
                          <StatusBadge status={item.status} />
                        </div>
                        <h3 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                          {item.title}
                        </h3>
                        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
                          <dt className="text-ink-muted">
                            {mentorText("deadline")}
                          </dt>
                          <dd className="text-right font-medium text-ink">
                            {formatDateTime(item.deadline)}
                          </dd>
                          <dt className="text-ink-muted">
                            {mentorText("maxScore")}
                          </dt>
                          <dd className="text-right font-medium tabular-nums text-ink">
                            {item.maxScore} {mentorText("points")}{" "}
                          </dd>
                        </dl>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                          {item.submissionCount !== undefined && (
                            <span>
                              {item.submissionCount} {mentorText("submitted3")}
                            </span>
                          )}
                          {item.pendingGradingCount !== undefined && (
                            <span
                              className={
                                item.pendingGradingCount > 0
                                  ? "font-semibold text-brand-700"
                                  : ""
                              }
                            >
                              {item.pendingGradingCount}{" "}
                              {mentorText("awaitingGrading")}{" "}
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
                              ? mentorText("notPublished")
                              : mentorText("viewSubmissions2")}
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
                      ? mentorText("noMatchingClasses")
                      : mentorText("noAssignedClasses")
                  }
                  description={
                    classSearch.trim()
                      ? mentorText("tryAnotherClassOrCourseName")
                      : mentorText(
                          "classesAssignedToYourMentorAccountWillAppearHere",
                        )
                  }
                />
              ) : (
                <ul
                  aria-label={mentorText("gradingClasses")}
                  className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
                >
                  {pageItems(classes.data).map((item) => {
                    const isCompleted = item.status === "Completed";
                    const isUpcoming = item.status === "Upcoming";
                    const iconBg = isCompleted
                      ? "bg-emerald-600 text-white"
                      : isUpcoming
                        ? "bg-amber-500 text-white"
                        : "bg-brand-600 text-white";
                    return (
                      <li
                        key={item.id}
                        className="group flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-400"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`grid size-10 shrink-0 place-items-center rounded-xl ${iconBg}`}
                            >
                              {isCompleted ? (
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="size-[18px]"
                                />
                              ) : (
                                <BookOpen
                                  aria-hidden="true"
                                  className="size-[18px]"
                                />
                              )}
                            </span>
                            <div className="min-w-0">
                              <h3 className="m-0 truncate text-base font-bold text-ink transition-colors group-hover:text-brand-700">
                                {item.name}
                              </h3>
                              <p className="m-0 mt-0.5 truncate text-xs text-ink-muted">
                                {[item.courseName, item.programName]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                          </div>
                          <StatusBadge status={item.status} />
                        </div>
                        <p className="m-0 flex items-center gap-1.5 text-xs font-medium text-ink-muted tabular-nums">
                          <Users
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-ink-subtle"
                          />
                          {item.activeEnrollmentsCount} / {item.capacity}{" "}
                          {mentorText("students")}
                        </p>
                        <div className="mt-auto flex justify-end border-t border-line/70 pt-3">
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={ArrowRight}
                            onClick={() => selectClass(item.id)}
                          >
                            {mentorText("viewAssignments")}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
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
          aria-label={mentorText("submissionQueue")}
          className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface"
        >
          {queueEnabled && selectedAssignment && (
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
              <div className="min-w-0 space-y-1">
                <h2 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                  {selectedAssignment.title}
                </h2>
                <p className="text-sm text-ink-muted">
                  {mentorText("due")}{" "}
                  {formatDateTime(selectedAssignment.deadline)} ·{" "}
                  {selectedAssignment.maxScore} {mentorText("points")}{" "}
                </p>
              </div>
              <span className="text-sm text-ink-muted">
                {queueStatus === "NotSubmitted" ? (
                  mentorText("missingStudentsCount", {
                    count: missing.data?.totalCount ?? 0,
                  })
                ) : (
                  <>
                    {submissions.data?.totalCount ?? "—"}{" "}
                    {submissions.data?.totalCount === 1
                      ? mentorText("submission")
                      : mentorText("submissions2")}
                  </>
                )}
              </span>
            </div>
          )}
          {queueEnabled && (
            <AssignmentAnalyticsPanel
              key={assignmentId}
              assignmentId={Number(assignmentId)}
              revision={analyticsRevision}
            />
          )}
          {queueEnabled && (
            <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[minmax(0,1fr)_220px] sm:p-5">
              <Field label={mentorText("searchStudents")}>
                <input
                  className={fieldControlClassName}
                  type="search"
                  maxLength={100}
                  value={queueSearch}
                  onChange={(e) => {
                    setQueueSearch(e.target.value);
                    setPageNumber(1);
                  }}
                />
              </Field>
              <Field label={mentorText("status")}>
                <select
                  className={fieldControlClassName}
                  value={queueStatus}
                  onChange={(e) => {
                    setQueueStatus(e.target.value as SubmissionStatus | "");
                    setPageNumber(1);
                  }}
                >
                  {(
                    [
                      "",
                      "NotSubmitted",
                      "Submitted",
                      "Late",
                      "Graded",
                      "Returned",
                    ] as const
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s === "NotSubmitted"
                        ? mentorText("notSubmitted")
                        : s
                          ? mentorStatus(s)
                          : mentorText("all")}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          {invalidSelection || classMismatch ? (
            <EmptyState
              title={mentorText("invalidAssignmentSelection")}
              description={mentorText(
                "returnToClassesAndChooseAnAssignmentInTheCorrectClass",
              )}
            />
          ) : single.error ? (
            <ErrorState error={single.error} onRetry={single.reload} />
          ) : single.loading ? (
            <SkeletonState />
          ) : !selectedAssignment ? (
            <EmptyState
              title={mentorText("assignmentNotFound")}
              description={mentorText(
                "thisAssignmentIsUnavailableReturnToClassesToChooseAnotherAssignment",
              )}
            />
          ) : queueStatus === "NotSubmitted" ? (
            missing.loading ? (
              <SkeletonState />
            ) : missing.error ? (
              <ErrorState error={missing.error} onRetry={missing.reload} />
            ) : (
              <>
                <DataTable
                  rows={pageItems(missing.data).map((row) => ({
                    ...row,
                    id: row.studentId,
                  }))}
                  columns={[
                    { key: "studentName", label: mentorText("student") },
                  ]}
                  emptyTitle={mentorText("noMatchingStudents")}
                />
                <Pagination
                  page={pageNumber}
                  pageSize={pageSize}
                  totalPages={pageCount(missing.data)}
                  totalCount={missing.data?.totalCount}
                  onChange={setPageNumber}
                />
              </>
            )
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
                  emptyTitle={mentorText("noSubmissionsYet")}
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
                          {mentorText("attempt")} {row.attemptNumber} ·{" "}
                          {formatDateTime(row.submittedAt) ||
                            mentorText("notSubmitted")}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-medium tabular-nums text-ink">
                            {row.currentGrade
                              ? `${row.currentGrade.score} / ${selectedAssignment?.maxScore ?? "—"}`
                              : mentorText("notGraded")}
                          </p>
                          {renderActions(row)}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title={mentorText("noSubmissionsYet")} />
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
                ? mentorMessage(
                    "gradeCorrectedTheStudentCanViewTheUpdatedResult",
                  )
                : mentorMessage(
                    "gradeSavedReturnTheResultWhenYouAreReadyToShareIt",
                  ),
            });
            submissions.reload();
            single.reload();
            setAnalyticsRevision((value) => value + 1);
          }}
        />
      )}
      <Modal
        open={Boolean(historyFor)}
        onClose={() => setHistoryFor(null)}
        title={mentorText("gradeHistory")}
        description={
          historyFor
            ? mentorText("studentAttempt", {
                name: historyFor.studentName,
                number: historyFor.attemptNumber,
              })
            : undefined
        }
        footer={
          <Button variant="secondary" onClick={() => setHistoryFor(null)}>
            {mentorText("close")}{" "}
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
          <EmptyState title={mentorText("noGradeHistory")} />
        ) : (
          <div className="space-y-3">
            {history.data.map((item) => (
              <article
                key={item.id}
                className="space-y-2 rounded-xl border border-line p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-base text-ink">
                    {item.score} {mentorText("points")}{" "}
                  </strong>
                  {item.isCurrent && (
                    <span className="text-xs font-medium text-brand-700">
                      {mentorText("currentGrade")}{" "}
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
                    {mentorText("reason")} {item.changeReason}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={Boolean(returning)}
        title={mentorText("returnResult")}
        description={mentorText("returnGradeDescription", {
          score: returning?.currentGrade
            ? mentorText("returnGradeScore", {
                score: returning.currentGrade.score,
                max: selectedAssignment?.maxScore ?? "—",
              })
            : "",
        })}
        confirmLabel={mentorText("returnResult2")}
        tone="primary"
        busy={busy}
        onCancel={() => setReturning(null)}
        onConfirm={() => void returnResult()}
      />
      {notice && (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          <MentorNotice message={notice.text} />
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
  useTranslation("mentor");
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="secondary"
        disabled={disabled || !canReview}
        onClick={onReview}
      >
        {mentorText("reviewGrade")}{" "}
      </Button>
      <ActionMenu
        items={[
          {
            label: mentorText("gradeHistory"),
            icon: History,
            onSelect: onHistory,
            disabled,
          },
          ...(row.status === "Graded"
            ? [
                {
                  label: mentorText("returnResult2"),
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
