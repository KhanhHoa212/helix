import {
  AssignmentScheduleDialog,
  ScheduleNotice,
} from "@/features/assignments/components/AssignmentScheduleDialog";
import { normalizeUiError } from "@/shared/i18n/message";
import { getLocale, useTranslation } from "@/shared/i18n";

import {
  MentorNotice,
  mentorMessage,
  mentorStatus,
  mentorText,
} from "@/features/mentor/i18n";

import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  patchCachedLists,
  removeItem,
  replaceItem,
} from "@/shared/api/optimistic";
import {
  assignmentDeleteWarning,
  submittedStudents,
} from "@/features/mentor/assignmentDeletion";
import {
  Plus,
  BookOpen,
  Calendar,
  Trash2,
  Lock,
  RotateCcw,
  Copy,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  CheckCircle,
  ArrowRight,
  Send,
} from "lucide-react";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Assignment } from "@/features/assignments/types";
import { CreateExerciseModal } from "./CreateExerciseModal";
import { EditDeadlineModal } from "./EditDeadlineModal";
import AssignmentFormDialog from "@/features/mentor/components/AssignmentFormDialog";
import ReuseAssignmentModal from "@/features/mentor/components/ReuseAssignmentModal";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { toast } from "@/shared/utils/toast";
import { normalizeApiError } from "@/shared/api/apiError";
import Pagination from "@/components/common/Pagination";
import ActionMenu, {
  type ActionMenuItem,
} from "@/components/common/ActionMenu";
import { ErrorState } from "@/components/common/AsyncStates";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface SessionExercisesTabProps {
  classId: number;
  sessionId: number;
  sessionTitle?: string | null;
}

export function SessionExercisesTab({
  classId,
  sessionId,
  sessionTitle,
}: SessionExercisesTabProps) {
  useTranslation("mentor");
  const [scheduling, setScheduling] = useState<Assignment | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [reuseSource, setReuseSource] = useState<Assignment | null>(null);
  const [deadlineModalAssignment, setDeadlineModalAssignment] =
    useState<Assignment | null>(null);
  const [reopeningAssignment, setReopeningAssignment] =
    useState<Assignment | null>(null);
  const [closingAssignment, setClosingAssignment] = useState<Assignment | null>(
    null,
  );
  const [deletingAssignment, setDeletingAssignment] =
    useState<Assignment | null>(null);
  const [publishingAssignment, setPublishingAssignment] =
    useState<Assignment | null>(null);
  const [unassignedExpanded, setUnassignedExpanded] = useState(false);

  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [unassignedPage, setUnassignedPage] = useState(1);

  // 1. Fetch exercises assigned to this session
  const {
    data: sessionAssignmentsPage,
    isLoading: loadingSessionAssignments,
    error: sessionAssignmentsError,
    refetch: refetchSessionAssignments,
  } = useQuery({
    queryKey: ["assignments", "session", classId, sessionId, sessionPage],
    queryFn: () =>
      assignmentsApi.list({
        sessionId,
        classId,
        pageNumber: sessionPage,
        pageSize: DEFAULT_PAGE_SIZE,
      }),
    enabled: !!sessionId && !!classId,
  });

  // 2. Fetch unassigned exercises of this class
  const {
    data: unassignedAssignmentsPage,
    isLoading: loadingUnassignedAssignments,
    error: unassignedAssignmentsError,
    refetch: refetchUnassigned,
  } = useQuery({
    queryKey: ["assignments", "unassigned", classId, unassignedPage],
    queryFn: () =>
      assignmentsApi.list({
        classId,
        unassignedOnly: true,
        pageNumber: unassignedPage,
        pageSize: DEFAULT_PAGE_SIZE,
      }),
    enabled: !!classId,
  });

  const sessionAssignments = sessionAssignmentsPage?.items || [];
  const unassignedAssignments = unassignedAssignmentsPage?.items || [];
  if (
    sessionAssignmentsPage &&
    sessionPage > Math.max(1, sessionAssignmentsPage.totalPages)
  )
    setSessionPage(Math.max(1, sessionAssignmentsPage.totalPages));
  if (
    unassignedAssignmentsPage &&
    unassignedPage > Math.max(1, unassignedAssignmentsPage.totalPages)
  )
    setUnassignedPage(Math.max(1, unassignedAssignmentsPage.totalPages));

  const handleRefresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["assignments"] });
    void queryClient.invalidateQueries({ queryKey: ["class-assignments"] });
    void queryClient.invalidateQueries({
      queryKey: ["class-assignment-count", classId],
    });
  };

  // Actions show at once; the server confirms in the background. Its reply replaces the
  // optimistic row (with the new version) and a refusal restores the previous lists.
  const sessionLists = ["assignments"] as const;
  const runInBackground = async (
    assignment: Assignment,
    change: (items: readonly Assignment[]) => readonly Assignment[],
    request: Promise<Assignment | void>,
    done: Parameters<typeof mentorMessage>[0],
    failed: Parameters<typeof mentorMessage>[0],
  ) => {
    setActionLoadingId(assignment.id);
    const undo = patchCachedLists<Assignment>(
      queryClient,
      sessionLists,
      change,
    );
    toast.success(<MentorNotice message={mentorMessage(done)} />);
    try {
      const saved = await request;
      if (saved)
        patchCachedLists<Assignment>(
          queryClient,
          sessionLists,
          replaceItem(assignment.id, () => saved),
        );
      handleRefresh();
    } catch (error) {
      undo();
      toast.error(
        <MentorNotice
          message={normalizeUiError(error, mentorMessage(failed))}
        />,
      );
    } finally {
      setActionLoadingId((current) =>
        current === assignment.id ? null : current,
      );
    }
  };

  // Close assignment
  const handleConfirmPublish = () => {
    if (!publishingAssignment) return;
    const assignment = publishingAssignment;
    setPublishingAssignment(null);
    void runInBackground(
      assignment,
      replaceItem(assignment.id, (row) => ({ ...row, status: "Published" })),
      assignmentsApi.open(assignment.id, assignment.updatedAt),
      "assignmentPublishedToClass",
      "unableToPublishAssignment",
    );
  };

  const handleCloseAssignment = (assignment: Assignment) => {
    setClosingAssignment(assignment);
  };

  const handleConfirmClose = () => {
    if (!closingAssignment) return;
    const assignment = closingAssignment;
    setClosingAssignment(null);
    void runInBackground(
      assignment,
      replaceItem(assignment.id, (row) => ({ ...row, status: "Closed" })),
      assignmentsApi.close(assignment.id, assignment.updatedAt),
      "assignmentClosedSuccessfully",
      "unableToCloseAssignment",
    );
  };

  // Reopen assignment
  const handleReopenAssignment = (assignment: Assignment) => {
    setReopeningAssignment(assignment);
  };

  // Delete draft assignment
  const handleDeleteDraft = (assignment: Assignment) => {
    setDeletingAssignment(assignment);
  };

  const deleteWarning = deletingAssignment
    ? assignmentDeleteWarning(deletingAssignment)
    : null;

  const handleConfirmDeleteDraft = () => {
    if (!deletingAssignment) return;
    const assignment = deletingAssignment;
    setDeletingAssignment(null);
    const confirmed = submittedStudents(assignment);
    void runInBackground(
      assignment,
      removeItem(assignment.id),
      assignmentsApi.delete(
        assignment.id,
        assignment.updatedAt,
        confirmed > 0 ? confirmed : undefined,
      ),
      "assignmentDeletedSuccessfully",
      "unableToDeleteAssignment",
    );
  };

  // Assign unassigned draft to this session
  const handleAssignDraftToSession = (assignment: Assignment) => {
    if (actionLoadingId === assignment.id) return;
    // Move the draft from "unassigned" into this session's list at once.
    const moved = { ...assignment, sessionId };
    const change = (items: readonly Assignment[]) =>
      items.some((item) => item.id === assignment.id)
        ? items.map((item) => (item.id === assignment.id ? moved : item))
        : items;
    void runInBackground(
      assignment,
      change,
      assignmentsApi.update(assignment.id, {
        classId: assignment.classId,
        title: assignment.title,
        instructions: assignment.instructions,
        skillAreaId: assignment.skillAreaId,
        deadline: assignment.deadline,
        maxScore: assignment.maxScore,
        allowLateSubmission: assignment.allowLateSubmission,
        latePenaltyPercent: assignment.latePenaltyPercent,
        allowResubmission: assignment.allowResubmission,
        maxResubmissionCount: assignment.maxResubmissionCount,
        maxSubmissionFiles: assignment.maxSubmissionFiles,
        showScoreImmediately: assignment.showScoreImmediately ?? true,
        showFeedbackImmediately: assignment.showFeedbackImmediately ?? true,
        expectedUpdatedAt: assignment.updatedAt,
        sessionId: sessionId,
      }),
      "assignmentLinkedToSessionSuccessfully",
      "unableToLinkAssignmentToSession",
    );
  };

  const getStatusBadge = (status: Assignment["status"]) => (
    <span
      className={`inline-flex min-h-6 shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium ${
        status === "Published"
          ? "bg-[var(--green-100)] text-[var(--green-700)]"
          : status === "PastDue"
            ? "bg-[var(--yellow-100)] text-[var(--yellow-800)]"
            : "bg-slate-100 text-ink-muted"
      }`}
    >
      {mentorStatus(status)}
    </span>
  );

  const openQuestions = (assignment: Assignment) =>
    navigate(`/mentor/assignments/${assignment.id}/exercise`, {
      state: { returnTo: location.pathname + location.search },
    });
  const openGrading = (assignment: Assignment) =>
    navigate(
      `/mentor/grading?assignmentId=${assignment.id}&classId=${classId}&returnTo=${encodeURIComponent(location.pathname + location.search)}`,
    );

  const assignmentActions = (assignment: Assignment): ActionMenuItem[] => {
    const locked = actionLoadingId === assignment.id;
    const items: ActionMenuItem[] = [];
    if (assignment.status !== "Draft" && assignment.hasInteractiveExercise) {
      items.push({
        label: mentorText("viewSubmissions2"),
        icon: CheckCircle,
        onSelect: () => openGrading(assignment),
      });
    }
    if (
      assignment.status !== "Closed" &&
      (assignment.status !== "Draft" || assignment.hasInteractiveExercise)
    ) {
      items.push({
        label: mentorText("editDetailsDeadline"),
        icon: Calendar,
        disabled: locked,
        onSelect: () => setDeadlineModalAssignment(assignment),
      });
    }
    if (assignment.status === "Draft" && !assignment.hasInteractiveExercise) {
      items.push({
        label: mentorText("publishToClass"),
        icon: Send,
        disabled: locked,
        onSelect: () => setPublishingAssignment(assignment),
      });
    }
    if (assignment.hasInteractiveExercise) {
      items.push({
        label: mentorText("reuseAssignment"),
        icon: Copy,
        disabled: locked,
        onSelect: () => {
          setReuseSource(assignment);
          setLibraryModalOpen(true);
        },
      });
    }
    if (assignment.status === "Draft") {
      items.push({
        label: mentorText("schedulePublication"),
        icon: Calendar,
        disabled: locked,
        onSelect: () => setScheduling(assignment),
      });
      items.push({
        label: mentorText("deleteDraft"),
        icon: Trash2,
        tone: "danger",
        divider: true,
        disabled: locked,
        onSelect: () => handleDeleteDraft(assignment),
      });
    } else {
      items.push({
        label:
          assignment.status === "Closed"
            ? mentorText("reopenAssignment")
            : mentorText("closeAssignment"),
        icon: assignment.status === "Closed" ? RotateCcw : Lock,
        disabled: locked,
        onSelect: () =>
          assignment.status === "Closed"
            ? handleReopenAssignment(assignment)
            : handleCloseAssignment(assignment),
      });
      items.push({
        label: mentorText("deleteAssignment"),
        icon: Trash2,
        tone: "danger",
        divider: true,
        disabled: locked,
        onSelect: () => handleDeleteDraft(assignment),
      });
    }
    return items;
  };

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="session-assignment-heading"
        className="min-w-0 rounded-2xl border border-line bg-surface"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-4 sm:p-5">
          <div className="min-w-0">
            <h2
              id="session-assignment-heading"
              className="text-lg font-semibold text-ink"
            >
              {mentorText("quizzesExercises")}{" "}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {sessionAssignmentsPage && sessionAssignmentsPage.totalCount > 0
                ? mentorText("assignmentsInSlot", {
                    count: sessionAssignmentsPage.totalCount,
                  })
                : mentorText("prepareAssignmentsForThisLesson")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => setLibraryModalOpen(true)}
              aria-label={mentorText("reuseAssignment")}
              variant="secondary"
              icon={Copy}
            >
              {mentorText("reuse")}{" "}
            </Button>
            <Button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              icon={Plus}
            >
              {mentorText("createAssignment")}{" "}
            </Button>
          </div>
        </header>
        {loadingSessionAssignments ? (
          <div
            role="status"
            aria-label={mentorText("loadingAssignments")}
            className="divide-y divide-line"
          >
            {[1, 2, 3].map((number) => (
              <div key={number} className="space-y-3 p-5">
                <div className="h-5 w-2/3 animate-pulse rounded bg-slate-100" />
                <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
                <div className="ml-auto h-10 w-32 animate-pulse rounded-xl bg-slate-100" />
              </div>
            ))}
          </div>
        ) : sessionAssignmentsError ? (
          <ErrorState
            error={normalizeApiError(sessionAssignmentsError)}
            onRetry={() => void refetchSessionAssignments()}
          />
        ) : sessionAssignments.length === 0 ? (
          <p className="px-5 py-8 text-sm leading-6 text-ink-muted">
            {mentorText(
              "noAssignmentsInThisSlotCreateAnAssignmentOrReuseOneFrom",
            )}{" "}
          </p>
        ) : (
          <div className="divide-y divide-line">
            {sessionAssignments.map((assignment) => {
              const deadline = new Date(assignment.deadline);
              const isOverdue =
                deadline < new Date() && assignment.status === "Published";
              const primaryLabel = assignment.hasInteractiveExercise
                ? assignment.status === "Draft"
                  ? mentorText("editQuestions")
                  : mentorText("viewQuestions")
                : assignment.status === "Draft"
                  ? mentorText("editDetails")
                  : mentorText("grade");
              return (
                <article
                  key={assignment.id}
                  className="min-w-0 px-4 py-5 sm:px-5"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <div
                      aria-hidden="true"
                      className="hidden size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 sm:grid"
                    >
                      {assignment.hasInteractiveExercise ? (
                        <BookOpen className="size-4" />
                      ) : (
                        <FileText className="size-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <h3
                          title={assignment.title}
                          className="min-w-0 break-words text-base font-semibold leading-6 text-ink"
                        >
                          {assignment.title}
                        </h3>
                        {getStatusBadge(assignment.status)}
                      </div>
                      <ScheduleNotice assignment={assignment} />
                      <p className="mt-1.5 text-sm text-ink-muted">
                        {assignment.hasInteractiveExercise
                          ? mentorText("onlineQuiz")
                          : mentorText("fileSubmission2")}
                        <span className="mx-2 text-ink-subtle">·</span>
                        {assignment.skillAreaName}
                        <span className="mx-2 text-ink-subtle">·</span>
                        {assignment.maxScore} {mentorText("points")}{" "}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-ink-muted">
                          {mentorText("due")}{" "}
                          <strong
                            className={`font-medium ${isOverdue ? "text-[var(--red-700)]" : "text-ink"}`}
                          >
                            {deadline.toLocaleString(getLocale(), {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </strong>
                        </span>
                        <div className="ml-auto flex items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={actionLoadingId === assignment.id}
                            onClick={() =>
                              assignment.hasInteractiveExercise
                                ? openQuestions(assignment)
                                : assignment.status === "Draft"
                                  ? setDeadlineModalAssignment(assignment)
                                  : openGrading(assignment)
                            }
                          >
                            {primaryLabel}
                          </Button>
                          <ActionMenu
                            label={mentorText("assignmentMoreOptions", {
                              title: assignment.title,
                            })}
                            items={assignmentActions(assignment)}
                            triggerClassName="rounded-xl hover:bg-brand-100"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      {sessionAssignmentsPage && (
        <Pagination
          page={sessionPage}
          pageSize={DEFAULT_PAGE_SIZE}
          totalPages={sessionAssignmentsPage.totalPages}
          totalCount={sessionAssignmentsPage.totalCount}
          onChange={setSessionPage}
          disabled={loadingSessionAssignments}
          hideOnSinglePage
        />
      )}

      {(loadingUnassignedAssignments ||
        unassignedAssignmentsError ||
        (unassignedAssignmentsPage?.totalCount ?? 0) > 0) && (
        <section className="min-w-0 rounded-2xl bg-surface px-5 py-4">
          <button
            type="button"
            onClick={() => setUnassignedExpanded(!unassignedExpanded)}
            aria-expanded={unassignedExpanded}
            aria-controls="unassigned-class-list"
            className="flex min-h-10 w-full items-center gap-3 text-left"
          >
            <Folder className="size-4 shrink-0 text-ink-muted" />
            <span className="min-w-0 flex-1 text-sm font-medium text-ink">
              {mentorText("classPool")}{" "}
            </span>
            <span className="text-xs text-ink-muted">
              {unassignedAssignmentsPage?.totalCount ?? "…"}{" "}
              {mentorText("unassignedLabel")}
            </span>
            {unassignedExpanded ? (
              <ChevronDown className="size-4 shrink-0 text-ink-muted" />
            ) : (
              <ChevronRight className="size-4 shrink-0 text-ink-muted" />
            )}
          </button>
          {unassignedExpanded && (
            <div id="unassigned-class-list" className="pt-3">
              <p className="mb-2 text-xs text-ink-muted">
                {mentorText(
                  "existingClassAssignmentsThatAreNotLinkedToASlot",
                )}{" "}
              </p>
              {loadingUnassignedAssignments ? (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 py-4 text-sm text-ink-muted"
                >
                  <DolphinSpinner className="size-4" />
                  {mentorText("loadingUnassignedAssignments")}{" "}
                </div>
              ) : unassignedAssignmentsError ? (
                <ErrorState
                  error={normalizeApiError(unassignedAssignmentsError)}
                  onRetry={() => void refetchUnassigned()}
                />
              ) : unassignedAssignments.length === 0 ? (
                <p className="py-4 text-sm text-ink-muted">
                  {mentorText("noUnassignedAssignmentsInThisClass")}{" "}
                </p>
              ) : (
                unassignedAssignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-line py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-sm font-medium text-ink">
                        {assignment.title}
                      </h3>
                      <p className="mt-1 text-xs text-ink-muted">
                        {mentorStatus(assignment.status)} ·{" "}
                        {assignment.skillAreaName} · {assignment.maxScore}{" "}
                        {mentorText("points")}{" "}
                      </p>
                    </div>
                    {assignment.status === "Draft" ? (
                      <Button
                        type="button"
                        onClick={() => handleAssignDraftToSession(assignment)}
                        disabled={actionLoadingId === assignment.id}
                        variant="ghost"
                        size="sm"
                      >
                        {mentorText("assignToThisSlot")}{" "}
                        <ArrowRight className="size-4" />
                      </Button>
                    ) : (
                      <span className="text-xs text-ink-muted">
                        {mentorText("publishedSessionLocked")}{" "}
                      </span>
                    )}
                  </div>
                ))
              )}
              {unassignedAssignmentsPage && (
                <Pagination
                  page={unassignedPage}
                  pageSize={DEFAULT_PAGE_SIZE}
                  totalPages={unassignedAssignmentsPage.totalPages}
                  totalCount={unassignedAssignmentsPage.totalCount}
                  onChange={setUnassignedPage}
                  disabled={loadingUnassignedAssignments}
                  hideOnSinglePage
                />
              )}
            </div>
          )}
        </section>
      )}
      <p className="pt-1 text-xs text-ink-muted">
        {mentorText("assignmentsCreatedHereBelongToTheSelectedSlot")}{" "}
      </p>

      {/* Modals */}
      <CreateExerciseModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={handleRefresh}
        classId={classId}
        sessionId={sessionId}
        sessionTitle={sessionTitle}
      />

      {libraryModalOpen && (
        <ReuseAssignmentModal
          sourceAssignment={reuseSource}
          onClose={() => {
            setLibraryModalOpen(false);
            setReuseSource(null);
          }}
          onSuccess={() => {
            setLibraryModalOpen(false);
            setReuseSource(null);
            handleRefresh();
          }}
          classId={classId}
          sessionId={sessionId}
        />
      )}

      {deadlineModalAssignment && (
        <AssignmentFormDialog
          assignment={deadlineModalAssignment}
          onClose={() => setDeadlineModalAssignment(null)}
          onSaved={() => {
            setDeadlineModalAssignment(null);
            handleRefresh();
          }}
        />
      )}

      {reopeningAssignment && (
        <EditDeadlineModal
          assignment={reopeningAssignment}
          isReopen={true}
          onClose={() => setReopeningAssignment(null)}
          onSuccess={() => {
            setReopeningAssignment(null);
            handleRefresh();
          }}
        />
      )}

      {/* Close Assignment Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(publishingAssignment)}
        title={mentorText("publishAssignment")}
        description={mentorText("publishInSlotDescription", {
          title: publishingAssignment?.title ?? mentorText("assignment"),
        })}
        confirmLabel={mentorText("publish")}
        busy={false}
        onCancel={() => setPublishingAssignment(null)}
        onConfirm={handleConfirmPublish}
      />
      <ConfirmDialog
        open={!!closingAssignment}
        title={mentorText("closeAssignment2")}
        description={mentorText("closeSubmissionsDescription", {
          title: closingAssignment?.title ?? "",
        })}
        confirmLabel={mentorText("closeSubmissions")}
        tone="danger"
        busy={false}
        onCancel={() => setClosingAssignment(null)}
        onConfirm={handleConfirmClose}
      />

      {/* Delete Draft Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingAssignment}
        {...(deletingAssignment?.status === "Draft"
          ? {
              title: mentorText("deleteDraftAssignment"),
              description: mentorText("deleteDraftDescription", {
                title: deletingAssignment.title,
              }),
              confirmLabel: mentorText("deleteDraft2"),
            }
          : {
              title: mentorText("deleteAssignment2"),
              description: [
                mentorText("confirmDeleteNamedAssignment", {
                  title: deletingAssignment?.title ?? "",
                }),
                deleteWarning?.message,
              ]
                .filter(Boolean)
                .join(" "),
              helpText: deleteWarning?.question,
              confirmLabel: deleteWarning?.question
                ? mentorText("deleteAnyway")
                : mentorText("delete"),
            })}
        tone="danger"
        busy={false}
        onCancel={() => setDeletingAssignment(null)}
        onConfirm={handleConfirmDeleteDraft}
      />
      {scheduling && (
        <AssignmentScheduleDialog
          key={scheduling.id}
          assignment={scheduling}
          onClose={() => setScheduling(null)}
          onChanged={handleRefresh}
        />
      )}
    </div>
  );
}
