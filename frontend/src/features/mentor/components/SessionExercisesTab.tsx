import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  BookOpen,
  Calendar,
  Clock,
  Edit,
  Trash2,
  Lock,
  RotateCcw,
  Copy,
  ChevronDown,
  ChevronRight,
  FileCheck,
  CheckCircle,
  ArrowRight,
  Loader2,
  Send,
} from "lucide-react";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type {
  Assignment,
  AssignmentStatus,
} from "@/features/assignments/types";
import { CreateExerciseModal } from "./CreateExerciseModal";
import { EditDeadlineModal } from "./EditDeadlineModal";
import AssignmentFormDialog from "@/features/mentor/components/AssignmentFormDialog";
import ReuseAssignmentModal from "@/features/mentor/components/ReuseAssignmentModal";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { toast } from "@/shared/utils/toast";
import { normalizeApiError } from "@/shared/api/apiError";
import Pagination from "@/components/common/Pagination";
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

  const getStatusBadge = (status: AssignmentStatus) => {
    switch (status) {
      case "Draft":
        return (
          <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 border border-amber-200">
            Draft
          </span>
        );
      case "Published":
        return (
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200">
            Published
          </span>
        );
      case "PastDue":
        return (
          <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 border border-rose-200">
            Past Due
          </span>
        );
      case "Closed":
        return (
          <span className="inline-flex items-center rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-muted border border-line">
            Closed
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-5 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Session Exercises & Assignments
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Prepare, manage interactive exercises, and assign tasks to learners
            in this session.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 xl:shrink-0">
          <Button
            type="button"
            onClick={() => setLibraryModalOpen(true)}
            variant="secondary"
            icon={BookOpen}
          >
            <span>Reuse assignment</span>
          </Button>
          <Button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            icon={Plus}
          >
            <span>Create assignment</span>
          </Button>
        </div>
      </div>

      {/* Session Assignments list */}
      <div className="space-y-3">
        {loadingSessionAssignments ? (
          <div className="flex items-center justify-center p-8 text-xs text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin mr-2 text-brand-500" />
            Loading assignments...
          </div>
        ) : sessionAssignmentsError ? (
          <ErrorState
            error={normalizeApiError(sessionAssignmentsError)}
            onRetry={() => void refetchSessionAssignments()}
          />
        ) : sessionAssignments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-white p-8 text-center sm:py-12">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <FileCheck className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-ink">
              No exercises assigned to this session yet
            </p>
            <p className="mt-2 max-w-md text-sm leading-6 text-ink-muted">
              Create assignments from Word/PDF, compose questions manually, or
              reuse an existing assignment.
            </p>
          </div>
        ) : (
          sessionAssignments.map((assignment) => {
            const isProcessing = actionLoadingId === assignment.id;
            const deadlineDate = new Date(assignment.deadline);
            const isOverdue =
              deadlineDate < new Date() && assignment.status === "Published";

            return (
              <div
                key={assignment.id}
                className="rounded-lg border border-line bg-surface p-4 shadow-sm hover:border-brand-300 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-xs text-ink">
                        {assignment.title}
                      </span>
                      {getStatusBadge(assignment.status)}
                      <span className="rounded bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700">
                        {assignment.skillAreaName}
                      </span>
                      {assignment.hasInteractiveExercise && (
                        <span className="rounded bg-accent-50 px-2 py-0.5 text-[10px] font-medium text-accent-700">
                          Interactive
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        Deadline:{" "}
                        <span
                          className={`font-medium ${isOverdue ? "text-danger-600" : "text-ink"}`}
                        >
                          {deadlineDate.toLocaleString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </span>
                      <span>Max score: {assignment.maxScore}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 self-end sm:self-center">
                    {assignment.status === "Draft" ? (
                      <>
                        <Button
                          type="button"
                          aria-label={
                            assignment.hasInteractiveExercise
                              ? "Edit questions"
                              : "Edit details & deadline"
                          }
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
                          variant="secondary"
                          size="sm"
                        >
                          <Edit className="h-3.5 w-3.5" />
                          <span>
                            {assignment.hasInteractiveExercise ? (
                              "Edit questions"
                            ) : (
                              <>
                                Edit details
                                <span className="hidden sm:inline">
                                  {" "}
                                  & deadline
                                </span>
                              </>
                            )}
                          </span>
                        </Button>
                        {!assignment.hasInteractiveExercise && (
                          <Button
                            type="button"
                            size="sm"
                            icon={Send}
                            disabled={actionLoadingId !== null}
                            onClick={() => setPublishingAssignment(assignment)}
                          >
                            Publish
                          </Button>
                        )}
                        <Button
                          type="button"
                          onClick={() => handleDeleteDraft(assignment)}
                          disabled={isProcessing}
                          variant="danger"
                          size="sm"
                          className="h-9 w-9 p-0"
                          title="Delete draft"
                          aria-label="Delete draft"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/mentor/grading?assignmentId=${assignment.id}&classId=${classId}`,
                            )
                          }
                          variant="primary"
                          size="sm"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          <span>Grade</span>
                        </Button>
                        {assignment.status !== "Closed" && (
                          <Button
                            type="button"
                            onClick={() =>
                              setDeadlineModalAssignment(assignment)
                            }
                            variant="ghost"
                            size="sm"
                            className="h-9 w-9 p-0"
                            title="Edit details & deadline"
                            aria-label="Edit details & deadline"
                          >
                            <Calendar className="h-4 w-4" />
                          </Button>
                        )}
                        {assignment.status === "Closed" ? (
                          <Button
                            type="button"
                            onClick={() => handleReopenAssignment(assignment)}
                            disabled={isProcessing}
                            variant="ghost"
                            size="sm"
                            className="h-9 w-9 p-0"
                            title="Reopen assignment"
                            aria-label="Reopen assignment"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            onClick={() => handleCloseAssignment(assignment)}
                            disabled={isProcessing}
                            variant="ghost"
                            size="sm"
                            className="h-9 w-9 p-0"
                            title="Close assignment"
                            aria-label="Close assignment"
                          >
                            <Lock className="h-4 w-4" />
                          </Button>
                        )}
                      </>
                    )}

                    {/* Reuse this exercise without opening a separate library. */}
                    {assignment.hasInteractiveExercise && (
                      <Button
                        type="button"
                        onClick={() => {
                          setReuseSource(assignment);
                          setLibraryModalOpen(true);
                        }}
                        disabled={
                          isProcessing || !assignment.hasInteractiveExercise
                        }
                        variant="ghost"
                        size="sm"
                        className="h-9 w-9 p-0"
                        title="Reuse assignment"
                        aria-label={`Reuse ${assignment.title}`}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Unassigned Class Assignments Collapsible Section */}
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
      <div className="rounded-lg border border-line bg-surface shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setUnassignedExpanded(!unassignedExpanded)}
          className="flex w-full items-center justify-between gap-3 p-3.5 text-left bg-surface hover:bg-surface-muted/50 transition-colors"
        >
          <div className="flex min-w-0 items-center gap-2">
            {unassignedExpanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
            )}
            <span className="text-xs font-semibold text-ink">
              Unassigned Class Assignments
            </span>
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
              {unassignedAssignmentsPage?.totalCount ?? 0}
            </span>
          </div>
          <span className="shrink-0 text-[11px] text-ink-muted">
            {unassignedExpanded ? "Collapse" : "Expand"}
          </span>
        </button>

        {unassignedExpanded && (
          <div className="border-t border-line p-4 space-y-2.5 bg-surface-muted/30">
            {loadingUnassignedAssignments ? (
              <div className="flex items-center justify-center p-4 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin mr-2 text-brand-500" />
                Loading unassigned assignments...
              </div>
            ) : unassignedAssignmentsError ? (
              <ErrorState
                error={normalizeApiError(unassignedAssignmentsError)}
                onRetry={() => void refetchUnassigned()}
              />
            ) : unassignedAssignments.length === 0 ? (
              <p className="text-xs text-ink-muted text-center py-2">
                No unassigned assignments in this class.
              </p>
            ) : (
              unassignedAssignments.map((assignment) => (
                <div
                  key={assignment.id}
                  className="flex items-center justify-between rounded-md border border-line bg-surface p-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex w-full flex-col gap-2 min-[900px]:w-auto min-[900px]:flex-row [&>button]:justify-center [&>button]:min-h-9 [&>button>svg]:shrink-0">
                      <span className="text-xs font-medium text-ink">
                        {assignment.title}
                      </span>
                      {getStatusBadge(assignment.status)}
                      <span className="text-[10px] text-ink-muted">
                        • {assignment.skillAreaName}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      Deadline:{" "}
                      {new Date(assignment.deadline).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 min-[900px]:w-auto min-[900px]:flex-row [&>button]:justify-center [&>button]:min-h-9 [&>button>svg]:shrink-0">
                    {assignment.status === "Draft" ? (
                      <Button
                        type="button"
                        onClick={() => handleAssignDraftToSession(assignment)}
                        disabled={actionLoadingId === assignment.id}
                        variant="secondary"
                        size="sm"
                      >
                        <span>Assign to this session</span>
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    ) : (
                      <span className="text-[11px] text-ink-muted italic">
                        Published (session locked)
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {unassignedExpanded && unassignedAssignmentsPage && (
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
