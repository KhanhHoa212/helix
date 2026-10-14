import { useState } from "react";
import { useNavigate } from "react-router";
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
  Bookmark,
  ChevronDown,
  ChevronRight,
  FileCheck,
  CheckCircle,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { exerciseTemplatesApi } from "@/features/exercises/api/exerciseTemplatesApi";
import type {
  Assignment,
  AssignmentStatus,
} from "@/features/assignments/types";
import { CreateExerciseModal } from "./CreateExerciseModal";
import { EditDeadlineModal } from "./EditDeadlineModal";
import { ExerciseLibraryPickerModal } from "./ExerciseLibraryPickerModal";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { toast } from "sonner";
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
  const queryClient = useQueryClient();

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [deadlineModalAssignment, setDeadlineModalAssignment] =
    useState<Assignment | null>(null);
  const [reopeningAssignment, setReopeningAssignment] =
    useState<Assignment | null>(null);
  const [closingAssignment, setClosingAssignment] = useState<Assignment | null>(
    null,
  );
  const [deletingAssignment, setDeletingAssignment] =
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
    queryKey: ["assignments", "session", sessionId, sessionPage],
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

  const handleRefresh = () => {
    refetchSessionAssignments();
    refetchUnassigned();
    queryClient.invalidateQueries({ queryKey: ["assignments"] });
    void queryClient.invalidateQueries({ queryKey: ["class-assignments"] });
    void queryClient.invalidateQueries({
      queryKey: ["class-assignment-count", classId],
    });
  };

  // Close assignment
  const handleCloseAssignment = (assignment: Assignment) => {
    setClosingAssignment(assignment);
  };

  const handleConfirmClose = async () => {
    if (!closingAssignment) return;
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
    if (!deletingAssignment) return;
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
      setActionLoadingId(null);
    }
  };

  // Save assignment as template
  const handleSaveAsTemplate = async (assignment: Assignment) => {
    setActionLoadingId(assignment.id);
    try {
      const template = await exerciseTemplatesApi.fromAssignment(
        assignment.id,
        `${assignment.title} (Template)`,
      );
      toast.success(`Saved "${template.title}" to template library!`);
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Unable to save as template.").message,
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  // Assign unassigned draft to this session
  const handleAssignDraftToSession = async (assignment: Assignment) => {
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
      <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Session Exercises & Assignments
          </h2>
          <p className="text-xs text-ink-muted">
            Prepare, manage interactive exercises, and assign tasks to learners
            in this session.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 min-[900px]:w-auto min-[900px]:flex-row [&>button]:justify-center [&>button]:min-h-9 [&>button>svg]:shrink-0">
          <button
            type="button"
            onClick={() => setLibraryModalOpen(true)}
            className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted transition-colors"
          >
            <BookOpen className="h-4 w-4 text-brand-600" />
            <span>Template Library</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="flex items-center gap-1.5 rounded-md bg-brand-700 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-800 transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Create Assignment</span>
          </button>
        </div>
      </div>

      {/* Session Assignments list */}
      <div className="space-y-3">
        {loadingSessionAssignments ? (
          <div className="flex items-center justify-center p-8 text-xs text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin mr-2 text-brand-500" />
            Loading assignments...
          </div>
        ) : sessionAssignments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-surface-muted/40 p-8 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600 mb-2">
              <FileCheck className="h-5 w-5" />
            </div>
            <p className="text-xs font-semibold text-ink">
              No exercises assigned to this session yet
            </p>
            <p className="text-[11px] text-ink-muted max-w-sm mt-0.5 mb-4">
              Create assignments from Word/PDF, compose questions manually, or
              choose from the template library.
            </p>
            <div className="flex w-full flex-col gap-2 min-[900px]:w-auto min-[900px]:flex-row [&>button]:justify-center [&>button]:min-h-9 [&>button>svg]:shrink-0">
              <button
                type="button"
                onClick={() => setLibraryModalOpen(true)}
                className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted transition-colors"
              >
                <BookOpen className="h-3.5 w-3.5 text-brand-600" />
                Browse Library
              </button>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="flex items-center gap-1.5 rounded-md bg-brand-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-brand-800 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Create New Exercise
              </button>
            </div>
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
                  <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                    {assignment.status === "Draft" ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/mentor/assignments/${assignment.id}/exercise`,
                            )
                          }
                          className="flex items-center gap-1 rounded-md bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100 transition-colors"
                        >
                          <Edit className="h-3.5 w-3.5" />
                          <span>Edit Exercise</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(assignment)}
                          disabled={isProcessing}
                          className="rounded-md p-1.5 text-danger-600 hover:bg-danger-50 transition-colors"
                          title="Delete draft"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/mentor/grading?assignmentId=${assignment.id}&classId=${classId}`,
                            )
                          }
                          className="flex items-center gap-1 rounded-md bg-brand-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-800 transition-colors shadow-sm"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          <span>Grade</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeadlineModalAssignment(assignment)}
                          className="rounded-md border border-line bg-surface p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                          title="Extend deadline"
                        >
                          <Calendar className="h-4 w-4" />
                        </button>
                        {assignment.status === "Closed" ? (
                          <button
                            type="button"
                            onClick={() => handleReopenAssignment(assignment)}
                            disabled={isProcessing}
                            className="rounded-md border border-line bg-surface p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                            title="Reopen assignment"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCloseAssignment(assignment)}
                            disabled={isProcessing}
                            className="rounded-md border border-line bg-surface p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                            title="Close assignment"
                          >
                            <Lock className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}

                    {/* Bookmark as template */}
                    <button
                      type="button"
                      onClick={() => handleSaveAsTemplate(assignment)}
                      disabled={isProcessing}
                      className="rounded-md border border-line bg-surface p-1.5 text-ink-muted hover:bg-surface-muted hover:text-brand-600 transition-colors"
                      title="Save as library template"
                    >
                      <Bookmark className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Unassigned Class Assignments Collapsible Section */}
      {sessionAssignmentsError && (
        <ErrorState
          error={normalizeApiError(sessionAssignmentsError)}
          onRetry={() => void refetchSessionAssignments()}
        />
      )}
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
          className="flex w-full items-center justify-between p-3.5 text-left bg-surface hover:bg-surface-muted/50 transition-colors"
        >
          <div className="flex w-full flex-col gap-2 min-[900px]:w-auto min-[900px]:flex-row [&>button]:justify-center [&>button]:min-h-9 [&>button>svg]:shrink-0">
            {unassignedExpanded ? (
              <ChevronDown className="h-4 w-4 text-ink-muted" />
            ) : (
              <ChevronRight className="h-4 w-4 text-ink-muted" />
            )}
            <span className="text-xs font-semibold text-ink">
              Unassigned Class Assignments
            </span>
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
              {unassignedAssignmentsPage?.totalCount ?? 0}
            </span>
          </div>
          <span className="text-[11px] text-ink-muted">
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
                      <button
                        type="button"
                        onClick={() => handleAssignDraftToSession(assignment)}
                        disabled={actionLoadingId === assignment.id}
                        className="flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100 transition-colors"
                      >
                        <span>Assign to this session</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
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

      <ExerciseLibraryPickerModal
        isOpen={libraryModalOpen}
        onClose={() => setLibraryModalOpen(false)}
        onSuccess={handleRefresh}
        classId={classId}
        sessionId={sessionId}
        sessionTitle={sessionTitle}
      />

      {deadlineModalAssignment && (
        <EditDeadlineModal
          assignment={deadlineModalAssignment}
          onClose={() => setDeadlineModalAssignment(null)}
          onSuccess={() => {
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
