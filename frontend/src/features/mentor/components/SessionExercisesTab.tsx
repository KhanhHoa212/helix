import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  Loader2,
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
  const mutationLock = useRef(false);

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

  // Close assignment
  const handleConfirmPublish = async () => {
    if (!publishingAssignment || mutationLock.current) return;
    mutationLock.current = true;
    setActionLoadingId(publishingAssignment.id);
    try {
      await assignmentsApi.open(
        publishingAssignment.id,
        publishingAssignment.updatedAt,
      );
      setPublishingAssignment(null);
      toast.success("Assignment published to class.");
      handleRefresh();
    } catch (error) {
      toast.error(
        normalizeApiError(error, "Unable to publish assignment.").message,
      );
    } finally {
      mutationLock.current = false;
      setActionLoadingId(null);
    }
  };

  const handleCloseAssignment = (assignment: Assignment) => {
    setClosingAssignment(assignment);
  };

  const handleConfirmClose = async () => {
    if (!closingAssignment || mutationLock.current) return;
    mutationLock.current = true;
    setActionLoadingId(closingAssignment.id);
    try {
      await assignmentsApi.close(
        closingAssignment.id,
        closingAssignment.updatedAt,
      );
      toast.success("Assignment closed successfully.");
      setClosingAssignment(null);
      handleRefresh();
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Unable to close assignment.").message,
      );
    } finally {
      mutationLock.current = false;
      setActionLoadingId(null);
    }
  };

  // Reopen assignment
  const handleReopenAssignment = (assignment: Assignment) => {
    setReopeningAssignment(assignment);
  };

  // Delete draft assignment
  const handleDeleteDraft = (assignment: Assignment) => {
    setDeletingAssignment(assignment);
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deletingAssignment || mutationLock.current) return;
    mutationLock.current = true;
    setActionLoadingId(deletingAssignment.id);
    try {
      await assignmentsApi.delete(
        deletingAssignment.id,
        deletingAssignment.updatedAt,
      );
      toast.success("Assignment deleted successfully.");
      setDeletingAssignment(null);
      handleRefresh();
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Unable to delete assignment.").message,
      );
    } finally {
      mutationLock.current = false;
      setActionLoadingId(null);
    }
  };

  // Assign unassigned draft to this session
  const handleAssignDraftToSession = async (assignment: Assignment) => {
    if (mutationLock.current) return;
    mutationLock.current = true;
    setActionLoadingId(assignment.id);
    try {
      await assignmentsApi.update(assignment.id, {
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
      });
      toast.success("Assignment linked to session successfully!");
      handleRefresh();
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Unable to link assignment to session.").message,
      );
    } finally {
      mutationLock.current = false;
      setActionLoadingId(null);
    }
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
      {status === "PastDue" ? "Past due" : status}
    </span>
  );

  const openQuestions = (assignment: Assignment) =>
    navigate(`/mentor/assignments/${assignment.id}/exercise`, {
      state: { returnTo: location.pathname + location.search },
    });
  const openGrading = (assignment: Assignment) =>
    navigate(
      `/mentor/grading?assignmentId=${assignment.id}&classId=${classId}`,
    );

  const assignmentActions = (assignment: Assignment): ActionMenuItem[] => {
    const locked = actionLoadingId !== null;
    const items: ActionMenuItem[] = [];
    if (assignment.status !== "Draft" && assignment.hasInteractiveExercise) {
      items.push({
        label: "View submissions",
        icon: CheckCircle,
        onSelect: () => openGrading(assignment),
      });
    }
    if (
      assignment.status !== "Closed" &&
      (assignment.status !== "Draft" || assignment.hasInteractiveExercise)
    ) {
      items.push({
        label: "Edit details & deadline",
        icon: Calendar,
        disabled: locked,
        onSelect: () => setDeadlineModalAssignment(assignment),
      });
    }
    if (assignment.status === "Draft" && !assignment.hasInteractiveExercise) {
      items.push({
        label: "Publish to class",
        icon: Send,
        disabled: locked,
        onSelect: () => setPublishingAssignment(assignment),
      });
    }
    if (assignment.hasInteractiveExercise) {
      items.push({
        label: "Reuse assignment",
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
        label: "Delete draft",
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
            ? "Reopen assignment"
            : "Close assignment",
        icon: assignment.status === "Closed" ? RotateCcw : Lock,
        disabled: locked,
        onSelect: () =>
          assignment.status === "Closed"
            ? handleReopenAssignment(assignment)
            : handleCloseAssignment(assignment),
      });
    }
    return items;
  };

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="session-assignment-heading"
        className="min-w-0 rounded-2xl border border-line bg-white"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-4 sm:p-5">
          <div className="min-w-0">
            <h2
              id="session-assignment-heading"
              className="text-lg font-semibold text-ink"
            >
              Quizzes & exercises
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {sessionAssignmentsPage && sessionAssignmentsPage.totalCount > 0
                ? `${sessionAssignmentsPage.totalCount} assignment${sessionAssignmentsPage.totalCount === 1 ? "" : "s"} in this slot`
                : "Prepare assignments for this lesson."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => setLibraryModalOpen(true)}
              aria-label="Reuse assignment"
              variant="secondary"
              icon={Copy}
            >
              Reuse
            </Button>
            <Button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              icon={Plus}
            >
              Create assignment
            </Button>
          </div>
        </header>
        {loadingSessionAssignments ? (
          <div
            role="status"
            aria-label="Loading assignments"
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
            No assignments in this slot. Create an assignment or reuse one from
            your classes.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {sessionAssignments.map((assignment) => {
              const deadline = new Date(assignment.deadline);
              const isOverdue =
                deadline < new Date() && assignment.status === "Published";
              const primaryLabel = assignment.hasInteractiveExercise
                ? assignment.status === "Draft"
                  ? "Edit questions"
                  : "View questions"
                : assignment.status === "Draft"
                  ? "Edit details"
                  : "Grade";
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
                      <p className="mt-1.5 text-sm text-ink-muted">
                        {assignment.hasInteractiveExercise
                          ? "Online quiz"
                          : "File submission"}
                        <span className="mx-2 text-ink-subtle">·</span>
                        {assignment.skillAreaName}
                        <span className="mx-2 text-ink-subtle">·</span>
                        {assignment.maxScore} points
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-ink-muted">
                          Due{" "}
                          <strong
                            className={`font-medium ${isOverdue ? "text-[var(--red-700)]" : "text-ink"}`}
                          >
                            {deadline.toLocaleString("en-GB", {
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
                            disabled={actionLoadingId !== null}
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
                            label={`More options for ${assignment.title}`}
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
        <section className="min-w-0 rounded-2xl bg-white px-5 py-4">
          <button
            type="button"
            onClick={() => setUnassignedExpanded(!unassignedExpanded)}
            aria-expanded={unassignedExpanded}
            aria-controls="unassigned-class-list"
            className="flex min-h-10 w-full items-center gap-3 text-left"
          >
            <Folder className="size-4 shrink-0 text-ink-muted" />
            <span className="min-w-0 flex-1 text-sm font-medium text-ink">
              Class pool
            </span>
            <span className="text-xs text-ink-muted">
              {unassignedAssignmentsPage?.totalCount ?? "…"} unassigned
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
                Existing class assignments that are not linked to a slot.
              </p>
              {loadingUnassignedAssignments ? (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 py-4 text-sm text-ink-muted"
                >
                  <Loader2 className="size-4 animate-spin" />
                  Loading unassigned assignments…
                </div>
              ) : unassignedAssignmentsError ? (
                <ErrorState
                  error={normalizeApiError(unassignedAssignmentsError)}
                  onRetry={() => void refetchUnassigned()}
                />
              ) : unassignedAssignments.length === 0 ? (
                <p className="py-4 text-sm text-ink-muted">
                  No unassigned assignments in this class.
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
                        {assignment.status} · {assignment.skillAreaName} ·{" "}
                        {assignment.maxScore} points
                      </p>
                    </div>
                    {assignment.status === "Draft" ? (
                      <Button
                        type="button"
                        onClick={() => handleAssignDraftToSession(assignment)}
                        disabled={actionLoadingId !== null}
                        variant="ghost"
                        size="sm"
                      >
                        Assign to this slot
                        <ArrowRight className="size-4" />
                      </Button>
                    ) : (
                      <span className="text-xs text-ink-muted">
                        Published (session locked)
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
        Assignments created here belong to the selected slot.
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
        title="Publish assignment?"
        description={`Students in this class will be able to submit work for "${publishingAssignment?.title ?? "this assignment"}" in this slot.`}
        confirmLabel="Publish"
        busy={actionLoadingId === publishingAssignment?.id}
        onCancel={() => setPublishingAssignment(null)}
        onConfirm={handleConfirmPublish}
      />
      <ConfirmDialog
        open={!!closingAssignment}
        title="Close Assignment"
        description={`Are you sure you want to close submissions for "${closingAssignment?.title}"? Students will no longer be able to submit their work.`}
        confirmLabel="Close Submissions"
        tone="danger"
        busy={actionLoadingId === closingAssignment?.id}
        onCancel={() => setClosingAssignment(null)}
        onConfirm={handleConfirmClose}
      />

      {/* Delete Draft Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingAssignment}
        title="Delete Draft Assignment"
        description={`Are you sure you want to delete draft assignment "${deletingAssignment?.title}"? This action cannot be undone.`}
        confirmLabel="Delete Draft"
        tone="danger"
        busy={actionLoadingId === deletingAssignment?.id}
        onCancel={() => setDeletingAssignment(null)}
        onConfirm={handleConfirmDeleteDraft}
      />
    </div>
  );
}
