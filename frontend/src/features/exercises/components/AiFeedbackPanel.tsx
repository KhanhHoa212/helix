import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Badge, Modal } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { toast as notify } from "@/shared/utils/toast";
import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import type {
  ExerciseFeedbackSummary,
  FeedbackItem,
  QuestionExplanationContent,
} from "@/features/exercises/types";
import { FeedbackHistoryModal } from "./FeedbackHistoryModal";
import { EditFeedbackModal } from "./EditFeedbackModal";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCw,
  Edit3,
  Check,
  X,
  History,
  Loader2,
  Info,
} from "lucide-react";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiFeedbackPanelProps {
  assignmentId: number;
  currentQuestionId?: string;
  readOnly?: boolean;
  exerciseStatus?: string;
  questionKind?: string;
  availableOptions?: { id: string; text?: string }[];
  acceptedAnswers?: string[];
  onEnsureSaved?: () => Promise<boolean>;
}

export const AiFeedbackPanel: React.FC<AiFeedbackPanelProps> = ({
  assignmentId,
  currentQuestionId,
  readOnly = false,
  exerciseStatus,
  questionKind,
  availableOptions,
  acceptedAnswers,
  onEnsureSaved,
}) => {
  const normalizedStatus = (exerciseStatus ?? "approved").toLowerCase();
  const canAuthorFeedback =
    normalizedStatus === "approved" ||
    normalizedStatus === "review" ||
    normalizedStatus === "none";
  const effectiveReadOnly = readOnly || !canAuthorFeedback;
  const queryClient = useQueryClient();
  const queryKey = ["exercise-ai-feedback-status", assignmentId];

  const {
    data: summary,
    isLoading,
    isError,
    error,
  } = useQuery<ExerciseFeedbackSummary>({
    queryKey,
    queryFn: ({ signal }) => aiFeedbackApi.getStatus(assignmentId, signal),
    staleTime: 1000 * 30,
  });

  const [historyOpen, setHistoryOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isApprovingAll, setIsApprovingAll] = useState(false);
  const [confirmApproveAllOpen, setConfirmApproveAllOpen] = useState(false);

  // F-25: Only pending items with valid content are eligible for Approve All.
  // Rejected and NeedsReview are strictly excluded to prevent accidental public release.
  const pendingItems =
    summary?.items.filter(
      (f) =>
        f.status === "Pending" &&
        Boolean(f.activeContentJson),
    ) ?? [];

  const currentFeedback = summary?.items.find(
    (f) => f.questionId === currentQuestionId,
  );

  let parsedContent: QuestionExplanationContent | null = null;
  if (currentFeedback?.activeContentJson) {
    try {
      parsedContent = JSON.parse(currentFeedback.activeContentJson);
    } catch {
      // JSON parse fallback
    }
  }

  const editableContent: QuestionExplanationContent = React.useMemo(() => {
    if (parsedContent) return parsedContent;
    return {
      explanation: currentFeedback?.activeContentJson || "",
    };
  }, [parsedContent, currentFeedback?.activeContentJson]);

  const invalidateFeedbackQueries = () => {
    queryClient.invalidateQueries({ queryKey });
    queryClient.invalidateQueries({ queryKey: ["feedback-history", assignmentId] });
  };

  // Mutations
  const generateMutation = useMutation({
    mutationFn: (qIds?: string[]) => aiFeedbackApi.generate(assignmentId, qIds),
    onSuccess: (result) => {
      invalidateFeedbackQueries();
      if (result.failedQuestionIds.length > 0) {
        const firstReason = result.failureReasons
          ? result.failureReasons[result.failedQuestionIds[0]]
          : undefined;
        const msg = firstReason
          ? `Generated ${result.questionsGenerated} questions, ${result.failedQuestionIds.length} failed: ${firstReason}`
          : `Generated ${result.questionsGenerated} questions, ${result.failedQuestionIds.length} failed.`;
        if (result.questionsGenerated === 0) {
          notify.error(msg);
        } else {
          notify.warning(msg);
        }
      } else {
        notify.success(
          `AI feedback generated for ${result.questionsGenerated} question(s)!`,
        );
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to generate feedback.";
      notify.error(msg);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (qId: string) => aiFeedbackApi.approve(assignmentId, qId),
    onSuccess: () => {
      invalidateFeedbackQueries();
      notify.success("Feedback approved successfully.");
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Approval failed.";
      notify.error(msg);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ qId, reason }: { qId: string; reason: string }) =>
      aiFeedbackApi.reject(assignmentId, qId, reason),
    onSuccess: () => {
      invalidateFeedbackQueries();
      notify.success("Feedback marked as rejected.");
      setRejectModalOpen(false);
      setRejectReason("");
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Rejection failed.";
      notify.error(msg);
    },
  });

  const regenerateMutation = useMutation({
    mutationFn: ({ qId, force }: { qId: string; force: boolean }) =>
      aiFeedbackApi.regenerate(assignmentId, qId, force),
    onSuccess: () => {
      invalidateFeedbackQueries();
      notify.success("Question feedback regenerated.");
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Regeneration failed.";
      notify.error(msg);
    },
  });

  const ensureExerciseReady = async () => {
    if (!onEnsureSaved) return true;
    return await onEnsureSaved();
  };

  const handleGenerateAll = async () => {
    setIsGeneratingAll(true);
    try {
      if (!(await ensureExerciseReady())) return;
      await generateMutation.mutateAsync(undefined);
    } finally {
      setIsGeneratingAll(false);
    }
  };

  const executeApproveAll = async () => {
    if (pendingItems.length === 0) return;
    setIsApprovingAll(true);
    try {
      if (!(await ensureExerciseReady())) return;
      let successCount = 0;
      const failedQuestionIds: string[] = [];
      for (const item of pendingItems) {
        try {
          await aiFeedbackApi.approve(assignmentId, item.questionId);
          successCount++;
        } catch {
          failedQuestionIds.push(item.questionId);
        }
      }
      invalidateFeedbackQueries();
      setConfirmApproveAllOpen(false);
      if (failedQuestionIds.length > 0) {
        notify.warning(
          `Approved ${successCount} feedback(s). ${failedQuestionIds.length} question(s) failed: [${failedQuestionIds.join(", ")}] (e.g. question content changed or requires review).`,
        );
      } else {
        notify.success(
          `Approved all ${successCount} pending question feedback(s) for student review!`,
        );
      }
    } finally {
      setIsApprovingAll(false);
    }
  };

  const handleGenerateCurrent = async () => {
    if (!currentQuestionId) return;
    if (!(await ensureExerciseReady())) return;
    generateMutation.mutate([currentQuestionId]);
  };

  const handleApproveCurrent = async () => {
    if (!currentQuestionId) return;
    if (!(await ensureExerciseReady())) return;
    approveMutation.mutate(currentQuestionId);
  };

  const handleRegenerateCurrent = async () => {
    if (!currentQuestionId) return;
    if (!(await ensureExerciseReady())) return;
    const isApproved = currentFeedback?.status === "Approved";
    regenerateMutation.mutate({ qId: currentQuestionId, force: isApproved });
  };

  const handleSaveEdit = async (updatedJson: string) => {
    if (!currentQuestionId) return;
    if (!(await ensureExerciseReady())) {
      throw new Error("Please save the exercise draft before updating feedback.");
    }
    await aiFeedbackApi.updateFeedback(assignmentId, currentQuestionId, updatedJson);
    invalidateFeedbackQueries();
    notify.success("Feedback updated and set to Pending.");
  };

  const getStatusBadge = (status: FeedbackItem["status"]) => {
    switch (status) {
      case "Approved":
        return (
          <Badge tone="success" className="flex items-center gap-1 font-semibold">
            <CheckCircle2 size={13} /> Approved
          </Badge>
        );
      case "Pending":
        return (
          <Badge tone="info" className="flex items-center gap-1 font-semibold">
            <Info size={13} /> Pending Review
          </Badge>
        );
      case "NeedsReview":
        return (
          <Badge tone="warning" className="flex items-center gap-1 font-semibold">
            <AlertTriangle size={13} /> Needs Review
          </Badge>
        );
      case "Rejected":
        return (
          <Badge tone="danger" className="flex items-center gap-1 font-semibold">
            <XCircle size={13} /> Rejected
          </Badge>
        );
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-line bg-surface p-5 shadow-sm space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Sparkles size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-ink">
              AI-Assisted Educational Feedback
            </h3>
            <p className="text-xs text-ink-muted">
              Pre-generated explanations & guidance for student review
            </p>
          </div>
        </div>

        {summary && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted mr-1">
              Coverage:{" "}
              <strong className="text-emerald-700">
                {summary.summary.approved}/{summary.summary.total}
              </strong>{" "}
              Approved
            </span>
            {!effectiveReadOnly && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  icon={isGeneratingAll ? Loader2 : Sparkles}
                  disabled={
                    isGeneratingAll ||
                    generateMutation.isPending ||
                    isApprovingAll
                  }
                  onClick={handleGenerateAll}
                  className={isGeneratingAll ? "animate-pulse" : ""}
                >
                  {isGeneratingAll
                    ? "Generating..."
                    : "Generate for All Questions"}
                </Button>
                {pendingItems.length > 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={isApprovingAll ? Loader2 : CheckCircle2}
                    disabled={isApprovingAll || isGeneratingAll}
                    onClick={() => setConfirmApproveAllOpen(true)}
                  >
                    {isApprovingAll
                      ? "Approving..."
                      : `Approve All Pending (${pendingItems.length})`}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {!canAuthorFeedback && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Info size={15} className="mt-0.5 shrink-0 text-amber-600" />
          <span>
            AI feedback authoring is unavailable while the exercise import status is{" "}
            <strong>{exerciseStatus}</strong>. Wait for conversion to finish before generating or editing feedback.
          </span>
        </div>
      )}

      {/* Selected Question Feedback Section */}
      {isLoading ? (
        <div className="flex items-center justify-center py-6 text-sm text-ink-muted">
          <DolphinSpinner size={18} className="mr-2 text-brand-600" />
          <span>Loading feedback status...</span>
        </div>
      ) : isError ? (
        <div className="flex items-center justify-between rounded-xl bg-amber-50 p-4 text-xs text-amber-800 border border-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600" />
            <span>
              Failed to load feedback status:{" "}
              {error instanceof Error ? error.message : "Network error"}.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => queryClient.invalidateQueries({ queryKey })}
          >
            Retry
          </Button>
        </div>
      ) : !currentQuestionId ? (
        <p className="text-xs text-ink-muted py-2 italic text-center">
          Select a question to inspect or manage its educational feedback.
        </p>
      ) : !currentFeedback ? (
        /* Empty feedback state */
        <div className="rounded-xl border border-dashed border-line bg-surface-muted p-5 text-center space-y-3">
          <p className="text-xs text-ink-muted">
            No feedback generated yet for Question {currentQuestionId}.
          </p>
          {!effectiveReadOnly && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={generateMutation.isPending ? Loader2 : Sparkles}
                disabled={generateMutation.isPending}
                onClick={handleGenerateCurrent}
              >
                {generateMutation.isPending ? "Generating..." : "Generate AI Feedback"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={Edit3}
                onClick={() => setEditOpen(true)}
              >
                Write Feedback Manually
              </Button>
            </div>
          )}
        </div>
      ) : (
        /* Feedback Active State */
        <div className="space-y-3">
          {/* Status & Actions bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-muted rounded-xl p-3">
            <div className="flex items-center gap-2">
              {getStatusBadge(currentFeedback.status)}
              <span className="text-xs text-ink-muted">
                Source: <strong>{currentFeedback.source}</strong> · Attempt #
                {currentFeedback.generationAttempt}
              </span>
              {currentFeedback.approvedByName && (
                <span className="text-xs text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">
                  Approved by {currentFeedback.approvedByName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                icon={History}
                onClick={() => setHistoryOpen(true)}
              >
                History ({currentFeedback.versionCount})
              </Button>

              {!effectiveReadOnly && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Edit3}
                    onClick={() => setEditOpen(true)}
                  >
                    Edit
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    icon={RotateCw}
                    disabled={regenerateMutation.isPending}
                    onClick={handleRegenerateCurrent}
                  >
                    Regenerate
                  </Button>

                  {currentFeedback.status === "Pending" && (
                    <Button
                      variant="primary"
                      size="sm"
                      icon={Check}
                      disabled={approveMutation.isPending}
                      onClick={handleApproveCurrent}
                    >
                      Approve
                    </Button>
                  )}

                  {currentFeedback.status !== "Rejected" && (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={X}
                      disabled={rejectMutation.isPending}
                      onClick={() => setRejectModalOpen(true)}
                    >
                      Reject
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {currentFeedback.rejectionReason && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <strong>Rejection note:</strong> {currentFeedback.rejectionReason}
            </p>
          )}

          {/* Feedback Body Preview */}
          {parsedContent ? (
            <div className="space-y-2.5 text-sm">
              <div className="rounded-xl border border-line bg-surface p-3.5 space-y-1.5">
                <span className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Explanation
                </span>
                <p className="text-ink leading-relaxed">
                  {parsedContent.explanation}
                </p>
              </div>

              {parsedContent.incorrectOptionExplanations &&
                Object.keys(parsedContent.incorrectOptionExplanations).length > 0 && (
                  <div className="rounded-xl border border-line/80 bg-surface-muted/40 p-3 space-y-1.5">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Wrong options
                    </span>
                    <ul className="divide-y divide-line/60 text-xs">
                      {Object.entries(parsedContent.incorrectOptionExplanations).map(
                        ([optKey, optExp]) => (
                          <li key={optKey} className="py-1.5 first:pt-0 last:pb-0 text-ink-muted">
                            <strong className="font-semibold text-ink">
                              Option {optKey}:{" "}
                            </strong>
                            <span>{optExp}</span>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}
            </div>
          ) : (
            <pre className="rounded-xl bg-surface-muted p-3 text-xs font-mono text-ink-muted max-h-40 overflow-y-auto whitespace-pre-wrap">
              {currentFeedback.activeContentJson}
            </pre>
          )}
        </div>
      )}

      {/* Reject Modal */}
      <Modal
        open={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Reject AI Feedback"
      >
        <div className="space-y-4 p-1">
          <p className="text-xs text-ink-muted">
            Provide a reason for rejecting this feedback to help track quality and revisions.
          </p>
          <AutoGrowTextarea
            value={rejectReason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRejectReason(e.target.value)}
            placeholder="e.g. Explanation contradicts option B, inaccurate grammar terminology..."
            className="w-full text-sm"
            rows={3}
          />
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button
              variant="secondary"
              onClick={() => setRejectModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!rejectReason.trim() || rejectMutation.isPending}
              onClick={() => {
                if (!currentQuestionId) return;
                rejectMutation.mutate({
                  qId: currentQuestionId,
                  reason: rejectReason.trim(),
                });
              }}
            >
              {rejectMutation.isPending ? "Rejecting..." : "Confirm Rejection"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* History Modal */}
      {currentQuestionId && (
        <FeedbackHistoryModal
          assignmentId={assignmentId}
          questionId={currentQuestionId}
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {/* Edit Modal */}
      {currentQuestionId && (
        <EditFeedbackModal
          questionId={currentQuestionId}
          initialContent={editableContent}
          isOpen={editOpen}
          onClose={() => setEditOpen(false)}
          onSave={handleSaveEdit}
          questionKind={questionKind}
          availableOptions={availableOptions}
          acceptedAnswers={acceptedAnswers}
        />
      )}
      {/* Confirm Approve All Modal */}
      <ConfirmDialog
        open={confirmApproveAllOpen}
        title={`Approve all ${pendingItems.length} pending feedback(s)?`}
        description="Once approved, these educational explanations will become visible to students who answer incorrectly after submitting. Any rejected or needs-review questions will remain unchanged."
        confirmLabel={`Approve ${pendingItems.length} pending feedback(s)`}
        cancelLabel="Cancel"
        tone="primary"
        busy={isApprovingAll}
        onCancel={() => setConfirmApproveAllOpen(false)}
        onConfirm={() => void executeApproveAll()}
      />
    </div>
  );
};

