import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast as notify } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import {
  generateFeedbackInBatches,
  type AiFeedbackBatchProgress,
} from "@/features/exercises/utils/aiFeedbackBatch";
import type {
  ExerciseDraft,
  ExerciseFeedbackSummary,
  FeedbackItem,
  QuestionExplanationContent,
} from "@/features/exercises/types";

export type QuestionAiStatus = "approved" | "pending" | "failed" | "none";

export interface UseExerciseAiFeedbackOptions {
  assignmentId: number;
  draft: ExerciseDraft;
  readOnly?: boolean;
  exerciseStatus?: string;
  onEnsureSaved?: () => Promise<boolean>;
}

export function parseFeedbackContent(
  json?: string | null,
): QuestionExplanationContent | null {
  if (!json?.trim()) return null;
  try {
    return JSON.parse(json) as QuestionExplanationContent;
  } catch {
    return { explanation: json };
  }
}

/**
 * Single source of truth for the AI explanation of one exercise. Call it once
 * per editor and share the result with every consumer (per-question panel,
 * bulk bar) so failed ids and batch progress stay consistent.
 */
export function useExerciseAiFeedback({
  assignmentId,
  draft,
  readOnly = false,
  exerciseStatus,
  onEnsureSaved,
}: UseExerciseAiFeedbackOptions) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = ["exercise-ai-feedback-status", assignmentId];

  const normalizedStatus = (exerciseStatus ?? "approved").toLowerCase();
  const canAuthorFeedback =
    normalizedStatus === "approved" ||
    normalizedStatus === "review" ||
    normalizedStatus === "none";
  const effectiveReadOnly = readOnly || !canAuthorFeedback;

  const { data: summary, isLoading } = useQuery<ExerciseFeedbackSummary>({
    queryKey,
    queryFn: ({ signal }) => aiFeedbackApi.getStatus(assignmentId, signal),
    staleTime: 1000 * 30,
  });

  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isApprovingAll, setIsApprovingAll] = useState(false);
  const [batchProgress, setBatchProgress] =
    useState<AiFeedbackBatchProgress | null>(null);
  const [failedQuestionIds, setFailedQuestionIds] = useState<Set<string>>(
    new Set(),
  );
  const batchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => batchAbortRef.current?.abort(), []);

  const invalidateQueries = () => {
    queryClient.invalidateQueries({ queryKey });
    queryClient.invalidateQueries({
      queryKey: ["feedback-history", assignmentId],
    });
  };

  const approveMutation = useMutation({
    mutationFn: (qId: string) => aiFeedbackApi.approve(assignmentId, qId),
    onSuccess: () => {
      invalidateQueries();
      notify.success(t("aiFeedback.successApproved"));
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : t("aiFeedback.loadError", { error: "Approval failed" });
      notify.error(msg);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ qId, reason }: { qId: string; reason: string }) =>
      aiFeedbackApi.reject(assignmentId, qId, reason),
    onSuccess: () => {
      invalidateQueries();
      notify.success(t("aiFeedback.successRejected"));
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : t("aiFeedback.loadError", { error: "Rejection failed" });
      notify.error(msg);
    },
  });

  const ensureExerciseReady = async () => {
    if (!onEnsureSaved) return true;
    return await onEnsureSaved();
  };

  const regenerateMutation = useMutation({
    mutationFn: async ({ qId, force }: { qId: string; force: boolean }) => {
      if (!(await ensureExerciseReady())) return false;
      await aiFeedbackApi.regenerate(assignmentId, qId, force);
      return true;
    },
    onSuccess: (done) => {
      invalidateQueries();
      if (done) notify.success(t("aiFeedback.successRegenerated"));
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : t("aiFeedback.loadError", { error: "Regeneration failed" });
      notify.error(msg);
    },
  });

  const generateOneMutation = useMutation({
    mutationFn: async (qId: string) => {
      if (!(await ensureExerciseReady())) return null;
      return await aiFeedbackApi.generate(assignmentId, [qId]);
    },
    onSuccess: (result, qId) => {
      if (!result) return;
      if (result.failedQuestionIds.includes(qId)) {
        setFailedQuestionIds((prev) => new Set(prev).add(qId));
        notify.error(
          result.failureReasons?.[qId] ?? t("aiFeedback.failedAlert"),
        );
      } else if (result.questionsGenerated > 0) {
        setFailedQuestionIds((prev) => {
          const next = new Set(prev);
          next.delete(qId);
          return next;
        });
        notify.success(t("aiFeedback.successGenerated", { count: 1 }));
      }
    },
    onError: (err: unknown) => {
      notify.error(getApiErrorMessage(err, t("aiFeedback.failedAlert")));
    },
    onSettled: () => {
      invalidateQueries();
    },
  });

  const feedbackByQuestionId = new Map<string, FeedbackItem>();
  if (summary?.items) {
    for (const item of summary.items) {
      feedbackByQuestionId.set(item.questionId, item);
    }
  }

  const getQuestionStatus = (qId: string): QuestionAiStatus => {
    if (failedQuestionIds.has(qId)) return "failed";
    const fb = feedbackByQuestionId.get(qId);
    if (!fb || !fb.activeContentJson?.trim()) return "none";
    if (fb.status === "Approved") return "approved";
    if (fb.status === "Rejected") return "none";
    return "pending";
  };

  const total = draft.questions.length;
  let approvedCount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  let noneCount = 0;

  for (const q of draft.questions) {
    const s = getQuestionStatus(q.id);
    if (s === "approved") approvedCount++;
    else if (s === "pending") pendingCount++;
    else if (s === "failed") failedCount++;
    else noneCount++;
  }

  const generatableCount = total - approvedCount;
  const needsReviewCount = draft.questions.filter(
    (q) => feedbackByQuestionId.get(q.id)?.status === "NeedsReview",
  ).length;
  // Bulk approve only covers server-Pending items; NeedsReview must be approved one by one.
  const bulkApprovableIds = draft.questions
    .filter(
      (q) =>
        getQuestionStatus(q.id) === "pending" &&
        feedbackByQuestionId.get(q.id)?.status === "Pending",
    )
    .map((q) => q.id);
  const bulkApprovableCount = bulkApprovableIds.length;

  const runBatch = async (ids: string[]) => {
    const controller = new AbortController();
    batchAbortRef.current = controller;
    setBatchProgress({ done: 0, total: ids.length });
    try {
      const outcome = await generateFeedbackInBatches({
        assignmentId,
        questionIds: ids,
        signal: controller.signal,
        onProgress: setBatchProgress,
        onChunkDone: invalidateQueries,
      });
      invalidateQueries();
      setFailedQuestionIds(new Set(outcome.failedIds));
      if (outcome.stoppedBy === "aborted") return;
      const failed = outcome.failedIds.length;
      if (outcome.stoppedBy === "conflict") {
        notify.error(
          outcome.errorMessage ?? t("aiFeedback.batchStoppedConflict"),
        );
      } else if (outcome.stoppedBy === "rateLimited") {
        notify.warning(
          t("aiFeedback.batchStoppedRateLimit", {
            generated: outcome.generated,
            remaining: failed,
          }),
        );
      } else if (failed > 0) {
        const message = t("aiFeedback.batchSummary", {
          generated: outcome.generated,
          skipped: outcome.skipped,
          failed,
        });
        if (outcome.generated === 0) notify.error(message);
        else notify.warning(message);
      } else {
        notify.success(
          t("aiFeedback.successGenerated", { count: outcome.generated }),
        );
      }
    } finally {
      if (batchAbortRef.current === controller) batchAbortRef.current = null;
      setBatchProgress(null);
    }
  };

  /** Generates explanations for every question that is not approved yet. */
  const handleGenerateAll = async () => {
    setIsGeneratingAll(true);
    try {
      if (!(await ensureExerciseReady())) return;
      const ids = draft.questions
        .filter((q) => getQuestionStatus(q.id) !== "approved")
        .map((q) => q.id);
      if (ids.length === 0) return;
      await runBatch(ids);
    } finally {
      setIsGeneratingAll(false);
    }
  };

  const handleApproveAllPending = async () => {
    const pendingQuestions = draft.questions.filter((q) =>
      bulkApprovableIds.includes(q.id),
    );
    if (pendingQuestions.length === 0) return;
    setIsApprovingAll(true);
    try {
      if (!(await ensureExerciseReady())) return;
      let successCount = 0;
      for (const q of pendingQuestions) {
        try {
          await aiFeedbackApi.approve(assignmentId, q.id);
          successCount++;
        } catch {
          // continue attempting remaining
        }
      }
      invalidateQueries();
      if (successCount === pendingQuestions.length) {
        notify.success(t("aiFeedback.successApproved"));
      } else {
        notify.warning(
          t("aiFeedback.approvePartial", {
            success: successCount,
            total: pendingQuestions.length,
          }),
        );
      }
    } finally {
      setIsApprovingAll(false);
    }
  };

  return {
    assignmentId,
    isLoading,
    effectiveReadOnly,
    feedbackByQuestionId,
    getQuestionStatus,
    parseContent: parseFeedbackContent,
    invalidateQueries,
    counts: {
      total,
      approved: approvedCount,
      pending: pendingCount,
      failed: failedCount,
      none: noneCount,
      generatable: generatableCount,
      needsReview: needsReviewCount,
      bulkApprovable: bulkApprovableCount,
    },
    approveMutation,
    rejectMutation,
    regenerateMutation,
    generateOneMutation,
    batchProgress,
    isGeneratingAll,
    isApprovingAll,
    handleGenerateAll,
    handleApproveAllPending,
  };
}

export type ExerciseAiFeedbackState = ReturnType<typeof useExerciseAiFeedback>;
