import {
  assignmentDeleteWarning,
  isSubmissionCountChanged,
  submittedStudents,
} from "@/features/mentor/assignmentDeletion";
import {
  AssignmentScheduleDialog,
  ScheduleNotice,
} from "@/features/assignments/components/AssignmentScheduleDialog";
import { normalizeUiError } from "@/shared/i18n/message";
import { formatDateTime } from "@/shared/utils/date";
import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import { useState, useEffect, useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  patchCachedLists,
  removeItem,
  replaceItem,
} from "@/shared/api/optimistic";
import {
  BookOpen,
  Calendar,
  Clock,
  Edit,
  Trash2,
  Lock,
  RotateCcw,
  Copy,
  Plus,
  Search,
  Eye,
  FileCheck,
  Tv,
} from "lucide-react";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type {
  Assignment,
  AssignmentStatus,
} from "@/features/assignments/types";
import type { ClassRecord } from "@/features/coordinator/types";
import { CreateExerciseModal } from "./CreateExerciseModal";
import AssignmentFormDialog from "@/features/mentor/components/AssignmentFormDialog";
import { EditDeadlineModal } from "./EditDeadlineModal";
import ReuseAssignmentModal from "@/features/mentor/components/ReuseAssignmentModal";
import { ExercisePreviewModal } from "./ExercisePreviewModal";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { StatusBadge, Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { toast } from "@/shared/utils/toast";
import { normalizeApiError } from "@/shared/api/apiError";

interface ClassAssignmentsViewProps {
  currentClass: ClassRecord;
}

export function ClassAssignmentsView({
  currentClass,
}: ClassAssignmentsViewProps) {
  useTranslation("mentor");
  const [scheduling, setScheduling] = useState<Assignment | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // 1. Sync Filters & Pagination directly with URL
  const search = searchParams.get("search") || "";
  const statusFilter =
    (searchParams.get("status") as AssignmentStatus | "") || "";
  const rawSession = searchParams.get("session");
  const selectedSessionFilter: number | "" = rawSession
    ? Number(rawSession)
    : "";
  const rawPage = Number(searchParams.get("page") || 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const updateFilters = useCallback(
    (updates: {
      search?: string;
      status?: string;
      session?: number | "";
      page?: number;
    }) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if ("search" in updates) {
          if (updates.search) next.set("search", updates.search);
          else next.delete("search");
        }
        if ("status" in updates) {
          if (updates.status) next.set("status", updates.status);
          else next.delete("status");
        }
        if ("session" in updates) {
          if (updates.session) next.set("session", String(updates.session));
          else next.delete("session");
        }
        if ("page" in updates) {
          if (updates.page && updates.page > 1)
            next.set("page", String(updates.page));
          else next.delete("page");
        }
        return next;
      });
    },
    [setSearchParams],
  );

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [reuseSource, setReuseSource] = useState<Assignment | null>(null);
  const [previewAssignment, setPreviewAssignment] = useState<Assignment | null>(
    null,
  );
  const [deadlineModalAssignment, setDeadlineModalAssignment] =
    useState<Assignment | null>(null);
  const [closingAssignment, setClosingAssignment] = useState<Assignment | null>(
    null,
  );
  const [reopeningAssignment, setReopeningAssignment] =
    useState<Assignment | null>(null);
  const [deletingAssignment, setDeletingAssignment] =
    useState<Assignment | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  // 1. Fetch Class Sessions for filtering
  const [sessionOptionsPage, setSessionOptionsPage] = useState(1);
  const [sessionOptionsClass, setSessionOptionsClass] = useState(
    currentClass.id,
  );
  if (sessionOptionsClass !== currentClass.id) {
    setSessionOptionsClass(currentClass.id);
    setSessionOptionsPage(1);
  }
  const sessionOptions = useQuery({
    queryKey: ["class-session-options", currentClass.id, sessionOptionsPage],
    queryFn: ({ signal }) =>
      sessionsApi.list(
        {
          classId: currentClass.id,
          pageNumber: sessionOptionsPage,
          pageSize: 20,
        },
        { signal },
      ),
    enabled: !!currentClass.id,
  });
  const sessionsData = sessionOptions.data;
  const validSessionId =
    Number.isInteger(selectedSessionFilter) &&
    Number(selectedSessionFilter) > 0;
  const selectedSession = useQuery({
    queryKey: [
      "class-assignment-selected-session",
      currentClass.id,
      selectedSessionFilter,
    ],
    queryFn: ({ signal }) =>
      sessionsApi.get(Number(selectedSessionFilter), { signal }),
    enabled: validSessionId,
  });

  // Verify that if a session filter is present in URL, it belongs to this class
  useEffect(() => {
    if (rawSession) {
      const status = selectedSession.error
        ? normalizeApiError(selectedSession.error).status
        : undefined;
      if (
        !validSessionId ||
        (selectedSession.data &&
          selectedSession.data.classId !== currentClass.id) ||
        status === 404 ||
        status === 403
      ) {
        updateFilters({ session: "", page: 1 });
      }
    }
  }, [
    rawSession,
    validSessionId,
    selectedSession.data,
    selectedSession.error,
    currentClass.id,
    updateFilters,
  ]);

  // 2. Fetch Assignments for this class
  const {
    data: assignmentsPage,
    isLoading,
    isError,
    error: assignmentsError,
    refetch,
  } = useQuery({
    queryKey: [
      "class-assignments",
      currentClass.id,
      statusFilter,
      selectedSessionFilter,
      search,
      page,
    ],
    queryFn: () =>
      assignmentsApi.list({
        classId: currentClass.id,
        status: statusFilter || undefined,
        sessionId: selectedSessionFilter
          ? Number(selectedSessionFilter)
          : undefined,
        search: search.trim() || undefined,
        pageNumber: page,
        pageSize: 20,
      }),
    enabled: !!currentClass.id,
  });

  const assignments = assignmentsPage?.items || [];
  const totalPages = assignmentsPage?.totalPages || 1;
  useEffect(() => {
    if (assignmentsPage && page > totalPages)
      updateFilters({ page: totalPages });
  }, [assignmentsPage, page, totalPages, updateFilters]);

  // Actions show at once and are confirmed in the background. The server's reply (with its
  // new version) replaces the optimistic row; a refusal puts the previous list back.
  const lists = ["class-assignments"] as const;
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: ["class-assignments"] });
    void queryClient.invalidateQueries({ queryKey: ["assignments"] });
  };
  const changeStatus = async (
    assignment: Assignment,
    status: Assignment["status"],
    request: Promise<Assignment>,
    done: Parameters<typeof mentorMessage>[0],
    failed: Parameters<typeof mentorMessage>[0],
  ) => {
    if (actionLoadingId === assignment.id) return;
    setActionLoadingId(assignment.id);
    const undo = patchCachedLists<Assignment>(
      queryClient,
      lists,
      replaceItem(assignment.id, (row) => ({ ...row, status })),
    );
    toast.success(<MentorNotice message={mentorMessage(done)} />);
    try {
      const saved = await request;
      patchCachedLists<Assignment>(
        queryClient,
        lists,
        replaceItem(assignment.id, () => saved),
      );
      settle();
    } catch (err) {
      undo();
      toast.error(
        <MentorNotice message={normalizeUiError(err, mentorMessage(failed))} />,
      );
    } finally {
      setActionLoadingId((current) =>
        current === assignment.id ? null : current,
      );
    }
  };

  const handlePublish = (assignment: Assignment) =>
    changeStatus(
      assignment,
      "Published",
      assignmentsApi.open(assignment.id, assignment.updatedAt),
      "assignmentPublishedSuccessfully",
      "failedToPublishAssignment",
    );

  const handleClose = () => {
    if (!closingAssignment) return;
    const assignment = closingAssignment;
    setClosingAssignment(null);
    void changeStatus(
      assignment,
      "Closed",
      assignmentsApi.close(assignment.id, assignment.updatedAt),
      "assignmentClosed",
      "failedToCloseAssignment",
    );
  };

  const deleteWarning = deletingAssignment
    ? assignmentDeleteWarning(deletingAssignment)
    : null;

  const handleDelete = async () => {
    if (!deletingAssignment) return;
    const assignment = deletingAssignment;
    const confirmed = submittedStudents(assignment);
    setDeletingAssignment(null);
    const undo = patchCachedLists<Assignment>(
      queryClient,
      lists,
      removeItem(assignment.id),
    );
    toast.success(
      <MentorNotice message={mentorMessage("assignmentDeleted")} />,
    );
    try {
      await assignmentsApi.delete(
        assignment.id,
        assignment.updatedAt,
        confirmed > 0 ? confirmed : undefined,
      );
      settle();
    } catch (err) {
      undo();
      // Someone submitted meanwhile: refresh so the mentor confirms the current count.
      if (isSubmissionCountChanged(err)) void refetch();
      toast.error(
        <MentorNotice
          message={normalizeUiError(
            err,
            mentorMessage("failedToDeleteAssignment"),
          )}
        />,
      );
    }
  };

  return (
    <div className="flex min-w-0 flex-col bg-transparent p-4 sm:p-6">
      {/* 1. Header & Actions Bar */}
      <div className="flex min-w-0 flex-col gap-4 pb-4 xl:flex-row xl:items-start xl:justify-between border-b border-line">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-words rounded-lg bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 [overflow-wrap:anywhere]">
              {currentClass.name}
            </span>
            <span className="text-slate-300">•</span>
            <span className="text-xs font-bold text-ink-muted">
              {assignmentsPage?.totalCount ?? assignments.length}{" "}
              {(assignmentsPage?.totalCount ?? assignments.length) === 1
                ? mentorText("assignment")
                : mentorText("assignments")}
            </span>
          </div>
          <h2 className="mt-2 text-xl font-semibold text-ink">
            {mentorText("classAssignments")}{" "}
          </h2>
          <p className="mt-1 text-sm leading-5 text-ink-muted text-pretty">
            {mentorText(
              "manageAssignmentsTrackStudentSubmissionsAndGradeAnswersForThisClass",
            )}{" "}
          </p>
        </div>

        <div className="flex flex-col gap-2 min-[400px]:flex-row xl:shrink-0">
          <Button
            size="sm"
            variant="secondary"
            icon={BookOpen}
            onClick={() => setLibraryModalOpen(true)}
          >
            {mentorText("reuseAssignment")}{" "}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={Plus}
            onClick={() => setCreateModalOpen(true)}
          >
            {mentorText("createAssignment")}{" "}
          </Button>
        </div>
      </div>

      {/* 2. Filter & Search Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 py-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl border border-line bg-surface-2/60 overflow-x-auto">
          {[
            { id: "", label: mentorText("all") },
            { id: "Draft", label: mentorText("drafts") },
            { id: "Published", label: mentorText("published") },
            { id: "Closed", label: mentorText("closed") },
          ].map((tab) => {
            const isSelected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => updateFilters({ status: tab.id, page: 1 })}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  isSelected
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink hover:bg-surface/50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right Search & Session Filter */}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) =>
                updateFilters({ search: e.target.value, page: 1 })
              }
              placeholder={mentorText("searchAssignments")}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-line bg-surface text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
            />
          </div>

          <select
            aria-label={mentorText("filterBySession")}
            value={selectedSessionFilter}
            onChange={(e) => {
              updateFilters({
                session: e.target.value ? Number(e.target.value) : "",
                page: 1,
              });
            }}
            className="text-xs rounded-xl border border-line bg-surface py-1.5 px-3 text-ink-muted focus:outline-none focus:ring-1 focus:ring-brand-600 truncate max-w-[160px]"
          >
            <option value="">{mentorText("allSessions")}</option>
            {selectedSession.data?.classId === currentClass.id &&
              !sessionsData?.items.some(
                (s) => s.id === selectedSession.data?.id,
              ) && (
                <option value={selectedSession.data.id}>
                  {mentorText("session")}
                  {selectedSession.data.id}:{" "}
                  {selectedSession.data.title ||
                    selectedSession.data.sessionDate}
                </option>
              )}
            {sessionsData?.items.map((s, idx) => (
              <option key={s.id} value={s.id}>
                {mentorText("session")}
                {(sessionOptionsPage - 1) * 20 + idx + 1}:{" "}
                {s.title || s.sessionDate}
              </option>
            ))}
          </select>
          {(sessionsData?.totalPages ?? 1) > 1 && (
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Button
                size="sm"
                variant="outline"
                aria-label={mentorText("previousSessionOptions")}
                disabled={sessionOptionsPage <= 1 || sessionOptions.isFetching}
                onClick={() => setSessionOptionsPage((p) => p - 1)}
              >
                {mentorText("previous")}{" "}
              </Button>
              <span>
                {sessionOptionsPage}/{sessionsData?.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                aria-label={mentorText("nextSessionOptions")}
                disabled={
                  sessionOptionsPage >= (sessionsData?.totalPages ?? 1) ||
                  sessionOptions.isFetching
                }
                onClick={() => setSessionOptionsPage((p) => p + 1)}
              >
                {mentorText("next")}{" "}
              </Button>
            </div>
          )}
          {sessionOptions.isError && (
            <ErrorState
              error={normalizeApiError(sessionOptions.error)}
              onRetry={() => void sessionOptions.refetch()}
            />
          )}
          {selectedSession.isError &&
            normalizeApiError(selectedSession.error).status !== 403 &&
            normalizeApiError(selectedSession.error).status !== 404 && (
              <ErrorState
                error={normalizeApiError(selectedSession.error)}
                onRetry={() => void selectedSession.refetch()}
              />
            )}
        </div>
      </div>

      {/* 3. Main Assignments List */}
      <div className="flex-1 space-y-3">
        {isLoading ? (
          <SkeletonState />
        ) : isError ? (
          <ErrorState
            error={normalizeApiError(assignmentsError)}
            onRetry={() => void refetch()}
          />
        ) : assignments.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-line rounded-2xl bg-surface-2/30 my-4">
            <BookOpen className="h-10 w-10 text-ink-muted mx-auto mb-3" />
            <h3 className="text-base font-bold text-ink">
              {mentorText("noAssignmentsFound")}{" "}
            </h3>
            <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
              {search || statusFilter || selectedSessionFilter
                ? mentorText(
                    "tryAdjustingYourSearchQueryOrSelectingADifferentFilter",
                  )
                : mentorText(
                    "createAnAssignmentOrReuseAnExistingExerciseToGetStarted",
                  )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {assignments.map((assignment) => {
              const pendingCount = assignment.pendingGradingCount ?? 0;
              const submissionCount = assignment.submissionCount ?? 0;
              const needsGrading =
                assignment.status === "Published" && pendingCount > 0;
              const isPastDue = assignment.isPastDue;

              return (
                <div
                  key={assignment.id}
                  className="p-4 sm:p-5 rounded-xl border border-line/90 bg-white hover:border-brand-300 hover:shadow-xs transition-all flex flex-col md:flex-row md:items-center justify-between gap-3.5"
                >
                  {/* Left info */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-brand-50 text-brand-800 border border-brand-100">
                        {assignment.skillAreaName || mentorText("general")}
                      </span>
                      <StatusBadge status={assignment.status} />
                      <ScheduleNotice assignment={assignment} />
                      {assignment.sessionId && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-ink-muted bg-surface-2 px-2 py-0.5 rounded border border-line">
                          <Calendar className="h-3 w-3 text-ink-muted" />
                          {assignment.sessionTitle ||
                            mentorText("sessionNumber", {
                              number: assignment.sessionId,
                            })}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-ink truncate hover:text-brand-700">
                      {assignment.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                      <span className="flex items-center gap-1">
                        <Clock
                          className={`h-3.5 w-3.5 ${isPastDue ? "text-red-600" : "text-ink-muted"}`}
                        />
                        <span
                          className={
                            isPastDue ? "text-red-700 font-semibold" : ""
                          }
                        >
                          {mentorText("deadline2")}{" "}
                          {formatDateTime(assignment.deadline)}
                        </span>
                      </span>

                      <span className="flex items-center gap-1 font-medium">
                        <FileCheck className="h-3.5 w-3.5 text-ink-muted" />
                        {mentorText("maxScore2")} {assignment.maxScore}{" "}
                        {mentorText("pts")}{" "}
                      </span>

                      {submissionCount > 0 && (
                        <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded border border-brand-100">
                          {submissionCount} {mentorText("submissions")}{" "}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Primary Contextual Action Button */}
                    {assignment.status === "Draft" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={Edit}
                        onClick={() =>
                          assignment.hasInteractiveExercise
                            ? navigate(
                                `/mentor/assignments/${assignment.id}/exercise`,
                                {
                                  state: {
                                    returnTo:
                                      location.pathname + location.search,
                                  },
                                },
                              )
                            : setDeadlineModalAssignment(assignment)
                        }
                      >
                        {assignment.hasInteractiveExercise
                          ? mentorText("editQuestions")
                          : mentorText("editDetailsDeadline")}
                      </Button>
                    ) : needsGrading ? (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={FileCheck}
                        onClick={() =>
                          navigate(
                            `/mentor/grading?assignmentId=${assignment.id}&classId=${currentClass.id}&returnTo=${encodeURIComponent(location.pathname + location.search)}`,
                          )
                        }
                      >
                        {mentorText("gradeSubmissions")}
                        {pendingCount} {mentorText("new")}{" "}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={FileCheck}
                        onClick={() =>
                          navigate(
                            `/mentor/grading?assignmentId=${assignment.id}&classId=${currentClass.id}&returnTo=${encodeURIComponent(location.pathname + location.search)}`,
                          )
                        }
                      >
                        {mentorText("viewSubmissions")}{" "}
                        {submissionCount > 0 ? `(${submissionCount})` : ""}
                      </Button>
                    )}

                    {/* Student Preview Button (Opens Mentor-authorized Preview Modal) */}
                    {assignment.hasInteractiveExercise && (
                      <button
                        type="button"
                        title={mentorText("previewAsStudent")}
                        aria-label={mentorText("previewAssignmentAsStudent", {
                          title: assignment.title,
                        })}
                        onClick={() => setPreviewAssignment(assignment)}
                        className="p-2 rounded-lg border border-line bg-surface hover:bg-surface-2 text-ink-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 cursor-pointer"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    )}

                    {/* Practice Mode Button */}
                    {assignment.hasInteractiveExercise && (
                      <button
                        type="button"
                        title={mentorText("practiceTogetherInClass")}
                        aria-label={mentorText("practiceAssignmentInClass", {
                          title: assignment.title,
                        })}
                        onClick={() =>
                          navigate(
                            `/mentor/assignments/${assignment.id}/exercise?mode=practice`,
                            {
                              state: {
                                returnTo: location.pathname + location.search,
                              },
                            },
                          )
                        }
                        className="p-2 rounded-lg border border-brand-200/80 bg-brand-50 hover:bg-brand-100 text-brand-700 hover:text-brand-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 cursor-pointer"
                      >
                        <Tv className="h-4 w-4" />
                      </button>
                    )}

                    <ActionMenu
                      label={mentorText("moreOptions")}
                      size="sm"
                      items={[
                        ...(assignment.status === "Draft"
                          ? [
                              {
                                label: mentorText("schedulePublication"),
                                icon: Calendar,
                                onSelect: () => setScheduling(assignment),
                              },
                              {
                                label: mentorText("publishNow"),
                                icon: BookOpen,
                                onSelect: () => void handlePublish(assignment),
                              },
                            ]
                          : []),
                        ...(assignment.status !== "Closed" &&
                        !(
                          assignment.status === "Draft" &&
                          !assignment.hasInteractiveExercise
                        )
                          ? [
                              {
                                label: mentorText("editDetailsDeadline"),
                                icon: Clock,
                                onSelect: () =>
                                  setDeadlineModalAssignment(assignment),
                              },
                            ]
                          : []),
                        ...(["Published", "PastDue"].includes(assignment.status)
                          ? [
                              {
                                label: mentorText("closeAssignment2"),
                                icon: Lock,
                                onSelect: () =>
                                  setClosingAssignment(assignment),
                              },
                            ]
                          : []),
                        ...(assignment.status !== "Draft" &&
                        assignment.hasInteractiveExercise
                          ? [
                              {
                                label: "View questions & AI feedback",
                                icon: BookOpen,
                                onSelect: () =>
                                  navigate(
                                    `/mentor/assignments/${assignment.id}/exercise`,
                                    {
                                      state: {
                                        returnTo:
                                          location.pathname + location.search,
                                      },
                                    },
                                  ),
                              },
                            ]
                          : []),
                        ...(assignment.status === "Closed"
                          ? [
                              {
                                label: mentorText("reopen"),
                                icon: RotateCcw,
                                onSelect: () =>
                                  setReopeningAssignment(assignment),
                              },
                            ]
                          : []),
                        ...(assignment.hasInteractiveExercise
                          ? [
                              {
                                label: mentorText("reuseAssignment"),
                                icon: Copy,
                                onSelect: () => {
                                  setReuseSource(assignment);
                                  setLibraryModalOpen(true);
                                },
                              },
                            ]
                          : []),
                        {
                          label: mentorText("delete"),
                          icon: Trash2,
                          tone: "danger" as const,
                          divider: true,
                          onSelect: () => setDeletingAssignment(assignment),
                        },
                      ].map((item) => ({
                        ...item,
                        disabled: actionLoadingId === assignment.id,
                      }))}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="pt-4">
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={assignmentsPage?.totalCount}
              pageSize={20}
              onChange={(newPage) => updateFilters({ page: newPage })}
            />
          </div>
        )}
      </div>

      {/* 4. Modals */}
      {createModalOpen && (
        <CreateExerciseModal
          isOpen={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          classId={currentClass.id}
          sessionId={
            selectedSessionFilter ? Number(selectedSessionFilter) : null
          }
          onCreated={() => {
            setCreateModalOpen(false);
            void refetch();
          }}
        />
      )}

      {libraryModalOpen && (
        <ReuseAssignmentModal
          sourceAssignment={reuseSource}
          onClose={() => {
            setLibraryModalOpen(false);
            setReuseSource(null);
          }}
          classId={currentClass.id}
          sessionId={
            selectedSessionFilter ? Number(selectedSessionFilter) : null
          }
          onSuccess={() => {
            setLibraryModalOpen(false);
            setReuseSource(null);
            void refetch();
          }}
        />
      )}

      {/* Mentor Student Preview Modal */}
      {previewAssignment && (
        <ExercisePreviewModal
          isOpen={!!previewAssignment}
          assignmentId={previewAssignment.id}
          title={previewAssignment.title}
          onClose={() => setPreviewAssignment(null)}
        />
      )}

      {deadlineModalAssignment && (
        <AssignmentFormDialog
          assignment={deadlineModalAssignment}
          onClose={() => setDeadlineModalAssignment(null)}
          onSaved={() => {
            setDeadlineModalAssignment(null);
            void refetch();
          }}
        />
      )}

      {/* Close Confirm */}
      <ConfirmDialog
        open={!!closingAssignment}
        title={mentorText("closeAssignment2")}
        description={mentorText("confirmCloseNamedAssignment", {
          title: closingAssignment?.title ?? "",
        })}
        confirmLabel={mentorText("closeAssignment2")}
        tone="danger"
        busy={false}
        onConfirm={handleClose}
        onCancel={() => setClosingAssignment(null)}
      />

      {/* Reopen Modal */}
      {reopeningAssignment && (
        <EditDeadlineModal
          assignment={reopeningAssignment}
          isReopen={true}
          onClose={() => setReopeningAssignment(null)}
          onSuccess={() => {
            setReopeningAssignment(null);
            void refetch();
          }}
        />
      )}

      {/* Delete Confirm */}
      <ConfirmDialog
        open={!!deletingAssignment}
        title={mentorText("deleteAssignment2")}
        description={[
          mentorText("confirmDeleteNamedAssignment", {
            title: deletingAssignment?.title ?? "",
          }),
          deleteWarning?.message,
        ]
          .filter(Boolean)
          .join(" ")}
        helpText={deleteWarning?.question}
        confirmLabel={
          deleteWarning?.question
            ? mentorText("deleteAnyway")
            : mentorText("delete")
        }
        tone="danger"
        busy={false}
        onConfirm={handleDelete}
        onCancel={() => setDeletingAssignment(null)}
      />
      {scheduling && (
        <AssignmentScheduleDialog
          key={scheduling.id}
          assignment={scheduling}
          onClose={() => setScheduling(null)}
          onChanged={() => {
            void refetch();
          }}
        />
      )}
    </div>
  );
}
