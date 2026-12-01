import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Clock,
  CircleDashed,
  Pencil,
  Check,
  CheckCheck,
  MoreHorizontal,
  RefreshCw,
  History,
  XCircle,
  Loader2,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { toast as notify } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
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
import { EditFeedbackModal } from "./EditFeedbackModal";
import { FeedbackHistoryModal } from "./FeedbackHistoryModal";
import { cn } from "@/shared/utils/cn";

type FilterStatus = "all" | "pending" | "failed" | "none" | "approved";

interface ExerciseAiFeedbackListViewProps {
  assignmentId: number;
  draft: ExerciseDraft;
  readOnly?: boolean;
  exerciseStatus?: string;
  onEnsureSaved?: () => Promise<boolean>; // className
}

export function ExerciseAiFeedbackListView({
  assignmentId,
  draft,
  readOnly = false,
  exerciseStatus,
  onEnsureSaved,
}: ExerciseAiFeedbackListViewProps) {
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

  const [activeFilter, setActiveFilter] = useState<FilterStatus>("all");
  const [openMenuQuestionId, setOpenMenuQuestionId] = useState<string | null>(
    null,
  );
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null,
  );
  const [historyQuestionId, setHistoryQuestionId] = useState<string | null>(
    null,
  );
  const [rejectingQuestionId, setRejectingQuestionId] = useState<string | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState("");
  const [confirmApproveAllOpen, setConfirmApproveAllOpen] = useState(false);
  const [confirmRegenerateAllOpen, setConfirmRegenerateAllOpen] =
    useState(false);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isApprovingAll, setIsApprovingAll] = useState(false);
  const [batchProgress, setBatchProgress] =
    useState<AiFeedbackBatchProgress | null>(null);
  const [failedQuestionIds, setFailedQuestionIds] = useState<Set<string>>(
    new Set(),
  );
  const batchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => batchAbortRef.current?.abort(), []);

  // Close more menu when clicking outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-more-menu]")) {
        setOpenMenuQuestionId(null);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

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
      setRejectingQuestionId(null);
      setRejectReason("");
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : t("aiFeedback.loadError", { error: "Rejection failed" });
      notify.error(msg);
    },
  });

  const regenerateMutation = useMutation({
    mutationFn: ({ qId, force }: { qId: string; force: boolean }) =>
      aiFeedbackApi.regenerate(assignmentId, qId, force),
    onSuccess: () => {
      invalidateQueries();
      notify.success(t("aiFeedback.successRegenerated"));
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : t("aiFeedback.loadError", { error: "Regeneration failed" });
      notify.error(msg);
    },
  });

  const feedbackByQuestionId = new Map<string, FeedbackItem>();
  if (summary?.items) {
    for (const item of summary.items) {
      feedbackByQuestionId.set(item.questionId, item);
    }
  }

  const getQuestionStatus = (
    qId: string,
  ): "approved" | "pending" | "failed" | "none" => {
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

  const missingCount = noneCount + failedCount;
  // Bulk approve only covers server-Pending items; NeedsReview must be approved one by one.
  const bulkApprovableIds = draft.questions
    .filter(
      (q) =>
        getQuestionStatus(q.id) === "pending" &&
        feedbackByQuestionId.get(q.id)?.status === "Pending",
    )
    .map((q) => q.id);
  const bulkApprovableCount = bulkApprovableIds.length;

  const ensureExerciseReady = async () => {
    if (!onEnsureSaved) return true;
    return await onEnsureSaved();
  };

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

  const handleGenerateMissing = async () => {
    setIsGeneratingAll(true);
    try {
      if (!(await ensureExerciseReady())) return;
      const targetIds = draft.questions
        .filter((q) => {
          const s = getQuestionStatus(q.id);
          return s === "none" || s === "failed";
        })
        .map((q) => q.id);
      const idsToRun =
        targetIds.length > 0 ? targetIds : draft.questions.map((q) => q.id);
      await runBatch(idsToRun);
    } finally {
      setIsGeneratingAll(false);
      setConfirmRegenerateAllOpen(false);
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
      setConfirmApproveAllOpen(false);
    }
  };

  const parseContent = (
    json?: string | null,
  ): QuestionExplanationContent | null => {
    if (!json?.trim()) return null;
    try {
      return JSON.parse(json) as QuestionExplanationContent;
    } catch {
      return { explanation: json };
    }
  };

  const filteredQuestions = draft.questions.filter((q) => {
    if (activeFilter === "all") return true;
    return getQuestionStatus(q.id) === activeFilter;
  });

  const editingQuestion = draft.questions.find(
    (q) => q.id === editingQuestionId,
  );
  const editingFeedback = editingQuestionId
    ? feedbackByQuestionId.get(editingQuestionId)
    : undefined;
  const editingParsedContent = editingFeedback?.activeContentJson
    ? parseContent(editingFeedback.activeContentJson)
    : null;
  const editingInitialContent: QuestionExplanationContent =
    editingParsedContent ?? {
      explanation: editingFeedback?.activeContentJson || "",
    };

  return (
    <div className="mx-auto grid grid-cols-1 max-w-[880px] gap-4 p-4 sm:p-6">
      {/* 1. Summary Block */}
      <section className="rounded-xl border border-line bg-white shadow-2xs p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="m-0 text-base font-bold text-ink">
              {t("aiFeedback.listTitle", { count: total })}
            </h2>
            <p className="m-0 mt-1 text-[13px] text-ink-muted">
              {t("aiFeedback.listSubtitle")}
            </p>
          </div>
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto">
            <Button
              variant="secondary"
              icon={isGeneratingAll ? Loader2 : Sparkles}
              disabled={
                isGeneratingAll ||
                effectiveReadOnly ||
                total === 0 ||
                isApprovingAll
              }
              isLoading={isGeneratingAll}
              onClick={() =>
                missingCount > 0
                  ? void handleGenerateMissing()
                  : setConfirmRegenerateAllOpen(true)
              }
            >
              {batchProgress
                ? batchProgress.waitingSeconds !== undefined
                  ? t("aiFeedback.waitingRateLimit", {
                      seconds: batchProgress.waitingSeconds,
                    })
                  : t("aiFeedback.generatingProgress", {
                      done: batchProgress.done,
                      total: batchProgress.total,
                    })
                : missingCount > 0
                  ? t("aiFeedback.generateMissingCount", { count: missingCount })
                  : t("aiFeedback.generateAllQuestionsCount", { count: total })}
            </Button>
            <Button
              variant="primary"
              icon={CheckCheck}
              disabled={
                bulkApprovableCount === 0 ||
                isApprovingAll ||
                isGeneratingAll ||
                effectiveReadOnly
              }
              isLoading={isApprovingAll}
              onClick={() => setConfirmApproveAllOpen(true)}
            >
              {t("aiFeedback.approvePendingCount", {
                count: bulkApprovableCount,
              })}
            </Button>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
          {total > 0 && (
            <>
              <span
                className="bg-emerald-600 h-full transition-all duration-300"
                style={{ width: `${(approvedCount / total) * 100}%` }}
              />
              <span
                className="bg-blue-600 h-full transition-all duration-300"
                style={{ width: `${(pendingCount / total) * 100}%` }}
              />
              <span
                className="bg-red-600 h-full transition-all duration-300"
                style={{ width: `${(failedCount / total) * 100}%` }}
              />
            </>
          )}
        </div>

        {/* Status statistics */}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span>
            <b className="text-emerald-700">{approvedCount}</b>{" "}
            {t("aiFeedback.countApproved", { count: "" }).trim()}
          </span>
          <span>
            <b className="text-blue-700">{pendingCount}</b>{" "}
            {t("aiFeedback.countPending", { count: "" }).trim()}
          </span>
          <span>
            <b className="text-red-700">{failedCount}</b>{" "}
            {t("aiFeedback.countFailed", { count: "" }).trim()}
          </span>
          <span>
            <b className="text-ink">{noneCount}</b>{" "}
            {t("aiFeedback.countNone", { count: "" }).trim()}
          </span>
        </div>
      </section>

      {/* 2. Filter Block */}
      <div className="min-w-0">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ["all", t("aiFeedback.filterAll"), total],
              ["pending", t("aiFeedback.filterPending"), pendingCount],
              ["failed", t("aiFeedback.filterFailed"), failedCount],
              ["none", t("aiFeedback.filterNone"), noneCount],
              ["approved", t("aiFeedback.filterApproved"), approvedCount],
            ] as const
          ).map(([key, label, count]) => {
            const isSelected = activeFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveFilter(key)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-colors",
                  isSelected
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : "border-line bg-white text-ink-muted hover:bg-surface-muted hover:text-ink",
                )}
                aria-pressed={isSelected}
              >
                <span>{label}</span>
                <span
                  className={cn(
                    "text-xs",
                    isSelected ? "text-brand-700" : "text-ink-muted",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Question Cards List */}
      <div className="grid min-w-0 grid-cols-1 gap-3">
        {isLoading ? (
          <div className="rounded-xl border border-line bg-white shadow-2xs p-6 flex items-center justify-center gap-3 text-sm text-ink-muted">
            <Loader2 className="size-4 animate-spin text-brand-600" />
            <span>{t("aiFeedback.loadingStatus")}</span>
          </div>
        ) : filteredQuestions.length === 0 ? (
          <div className="rounded-xl border border-line bg-white shadow-2xs p-8 text-center text-sm text-ink-muted">
            {t("aiFeedback.noFeedbackForQuestion")}
          </div>
        ) : (
          filteredQuestions.map((q) => {
            const qIndex = draft.questions.findIndex((item) => item.id === q.id);
            const status = getQuestionStatus(q.id);
            const fb = feedbackByQuestionId.get(q.id);
            const content = parseContent(fb?.activeContentJson);

            const isMenuOpen = openMenuQuestionId === q.id;

            return (
              <article key={q.id} className="rounded-xl border border-line bg-white shadow-2xs p-4 sm:p-5 space-y-3">
                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">
                      {t("aiFeedback.questionCardTitle", { number: qIndex + 1 })}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {t("aiFeedback.correctAnswerLabel")}{" "}
                      <b className="text-ink">
                        {q.kind === "TrueFalse"
                          ? q.acceptedAnswers[0] === "True"
                            ? t("aiFeedback.trueValue")
                            : t("aiFeedback.falseValue")
                          : `(${q.acceptedAnswers.join(", ") || "—"})`}
                      </b>
                    </span>

                    {/* Status Badge */}
                    {status === "approved" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="size-3 text-emerald-600" />
                        <span>{t("aiFeedback.statusApproved")}</span>
                      </span>
                    )}
                    {status === "pending" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">
                        <Clock className="size-3 text-blue-600" />
                        <span>{t("aiFeedback.statusPending")}</span>
                      </span>
                    )}
                    {status === "failed" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
                        <AlertTriangle className="size-3 text-red-600" />
                        <span>{t("aiFeedback.filterFailed")}</span>
                      </span>
                    )}
                    {status === "none" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-muted">
                        <CircleDashed className="size-3" />
                        <span>{t("aiFeedback.filterNone")}</span>
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5" data-more-menu>
                    {status === "none" || status === "failed" ? (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Sparkles}
                          disabled={effectiveReadOnly}
                          onClick={() =>
                            regenerateMutation.mutate({ qId: q.id, force: true })
                          }
                        >
                          {status === "failed"
                            ? t("aiFeedback.regenerate")
                            : t("aiFeedback.generateFeedback")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Pencil}
                          disabled={effectiveReadOnly}
                          onClick={() => setEditingQuestionId(q.id)}
                        >
                          {t("aiFeedback.writeManual")}
                        </Button>
                      </>
                    ) : (
                      <>
                        {status === "pending" && (
                          <Button
                            variant="primary"
                            size="sm"
                            icon={Check}
                            disabled={effectiveReadOnly}
                            onClick={() => approveMutation.mutate(q.id)}
                          >
                            {t("aiFeedback.approve")}
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Pencil}
                          disabled={effectiveReadOnly}
                          onClick={() => setEditingQuestionId(q.id)}
                        >
                          {t("aiFeedback.edit")}
                        </Button>

                        {/* More menu */}
                        <div className="relative">
                          <button
                            type="button"
                            aria-label={t("aiFeedback.moreActions")}
                            onClick={() =>
                              setOpenMenuQuestionId(
                                isMenuOpen ? null : q.id,
                              )
                            }
                            className="inline-flex size-8 items-center justify-center rounded-lg border border-line bg-white text-ink-muted hover:bg-surface-muted hover:text-ink transition"
                          >
                            <MoreHorizontal className="size-4" />
                          </button>

                          {isMenuOpen && (
                            <div className="absolute right-0 top-full z-20 mt-1 min-w-44 rounded-lg border border-line bg-white p-1 shadow-lg grid gap-0.5">
                              <button
                                type="button"
                                disabled={effectiveReadOnly}
                                onClick={() => {
                                  setOpenMenuQuestionId(null);
                                  regenerateMutation.mutate({
                                    qId: q.id,
                                    force: true,
                                  });
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
                              >
                                <RefreshCw className="size-3.5 text-ink-muted" />
                                <span>{t("aiFeedback.regenerate")}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuQuestionId(null);
                                  setHistoryQuestionId(q.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-muted"
                              >
                                <History className="size-3.5 text-ink-muted" />
                                <span>{t("aiFeedback.historyAction")}</span>
                              </button>
                              <button
                                type="button"
                                disabled={effectiveReadOnly}
                                onClick={() => {
                                  setOpenMenuQuestionId(null);
                                  setRejectingQuestionId(q.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <XCircle className="size-3.5 text-red-600" />
                                <span>{t("aiFeedback.reject")}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Prompt */}
                <p className="m-0 text-[13px] leading-5 text-ink-muted line-clamp-2">
                  {q.prompt}
                </p>

                {/* Feedback Body */}
                <div className="border-t border-line pt-3">
                  {status === "failed" ? (
                    <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-900 border border-red-200">
                      <AlertTriangle className="size-4 mt-0.5 shrink-0 text-red-600" />
                      <span>{t("aiFeedback.failedAlert")}</span>
                    </div>
                  ) : status === "none" ? (
                    <div className="grid gap-1">
                      <p className="m-0 text-xs text-ink-muted italic">
                        {t("aiFeedback.noneNotice")}
                      </p>
                      {fb?.status === "Rejected" && fb.rejectionReason && (
                        <p className="m-0 text-xs text-ink-muted">
                          {t("aiFeedback.rejectionNote", {
                            reason: fb.rejectionReason,
                          })}
                        </p>
                      )}
                    </div>
                  ) : content ? (
                    <div className="grid gap-2 text-sm leading-6 text-ink">
                      {content.translation && (
                        <p className="m-0">
                          <b className="font-semibold text-ink">
                            {t("aiFeedback.translationLabel")}{" "}
                          </b>
                          <span>{content.translation}</span>
                        </p>
                      )}
                      {content.explanation && (
                        <p className="m-0">
                          <b className="font-semibold text-ink">
                            {t("aiFeedback.analysisLabel")}{" "}
                          </b>
                          <span>{content.explanation}</span>
                        </p>
                      )}
                      {content.incorrectOptionExplanations &&
                        Object.keys(content.incorrectOptionExplanations).length >
                          0 && (
                          <ul className="m-0 grid gap-1 pl-4 list-disc marker:text-ink-subtle text-xs leading-5">
                            {Object.entries(
                              content.incorrectOptionExplanations,
                            ).map(([k, v]) => (
                              <li key={k}>
                                <b className="font-semibold">({k})</b> {v}
                              </li>
                            ))}
                          </ul>
                        )}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })
        )}

        {filteredQuestions.length > 0 && (
          <p className="m-0 text-center text-xs text-ink-muted pt-2">
            {t("aiFeedback.showingCountNotice", {
              visible: filteredQuestions.length,
              total,
            })}
          </p>
        )}
      </div>

      {/* Edit Modal */}
      {editingQuestion && (
        <EditFeedbackModal
          isOpen={Boolean(editingQuestionId)}
          questionId={editingQuestion.id}
          initialContent={editingInitialContent}
          questionKind={editingQuestion.kind}
          availableOptions={editingQuestion.options}
          acceptedAnswers={editingQuestion.acceptedAnswers}
          onClose={() => setEditingQuestionId(null)}
          onSave={async (updatedJson) => {
            await aiFeedbackApi.updateFeedback(
              assignmentId,
              editingQuestion.id,
              updatedJson,
            );
            invalidateQueries();
            notify.success(t("aiFeedback.successUpdated"));
            setEditingQuestionId(null);
          }}
        />
      )}

      {/* History Modal */}
      {historyQuestionId && (
        <FeedbackHistoryModal
          isOpen={Boolean(historyQuestionId)}
          assignmentId={assignmentId}
          questionId={historyQuestionId}
          onClose={() => setHistoryQuestionId(null)}
        />
      )}

      {/* Reject Modal */}
      <Modal
        open={Boolean(rejectingQuestionId)}
        onClose={() => {
          setRejectingQuestionId(null);
          setRejectReason("");
        }}
        title={t("aiFeedback.rejectModalTitle")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setRejectingQuestionId(null);
                setRejectReason("");
              }}
            >
              {t("aiFeedback.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={rejectMutation.isPending}
              isLoading={rejectMutation.isPending}
              onClick={() => {
                if (!rejectingQuestionId) return;
                rejectMutation.mutate({
                  qId: rejectingQuestionId,
                  reason: rejectReason.trim(),
                });
              }}
            >
              {t("aiFeedback.confirmReject")}
            </Button>
          </div>
        }
      >
        <p className="text-xs text-ink-muted">
          {t("aiFeedback.rejectModalDesc")}
        </p>
        <div className="mt-3">
          <AutoGrowTextarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder={t("aiFeedback.rejectReasonPlaceholder")}
            rows={3}
            className="w-full text-xs"
          />
        </div>
      </Modal>

      {/* Confirm Approve All */}
      <ConfirmDialog
        open={confirmApproveAllOpen}
        title={t("aiFeedback.confirmApproveAllTitle", {
          count: bulkApprovableCount,
        })}
        description={t("aiFeedback.confirmApproveAllDesc")}
        confirmLabel={t("aiFeedback.approveAll", {
          count: bulkApprovableCount,
        })}
        cancelLabel={t("aiFeedback.cancel")}
        busy={isApprovingAll}
        onConfirm={() => void handleApproveAllPending()}
        onCancel={() => setConfirmApproveAllOpen(false)}
      />

      {/* Confirm regenerate everything (no missing questions) */}
      <ConfirmDialog
        open={confirmRegenerateAllOpen}
        title={t("aiFeedback.confirmRegenerateAllTitle")}
        description={t("aiFeedback.confirmRegenerateAllDesc")}
        confirmLabel={t("aiFeedback.confirmRegenerateAllConfirm")}
        cancelLabel={t("aiFeedback.cancel")}
        busy={isGeneratingAll}
        onConfirm={() => void handleGenerateMissing()}
        onCancel={() => setConfirmRegenerateAllOpen(false)}
      />
    </div>
  );
};
