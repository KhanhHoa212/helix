import { useEffect, useState } from "react";
import {
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Clock,
  CircleDashed,
  Pencil,
  Check,
  MoreHorizontal,
  RefreshCw,
  History,
  XCircle,
  Loader2,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { toast as notify } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import type { ExerciseAiFeedbackState } from "@/features/exercises/hooks/useExerciseAiFeedback";
import type {
  ExerciseQuestion,
  QuestionExplanationContent,
} from "@/features/exercises/types";
import { AiExplanationBulkBar } from "./AiExplanationBulkBar";
import { EditFeedbackModal } from "./EditFeedbackModal";
import { FeedbackHistoryModal } from "./FeedbackHistoryModal";

export function QuestionAiExplanationPanel({
  question,
  feedback,
  busy = false,
}: {
  question: ExerciseQuestion;
  feedback: ExerciseAiFeedbackState;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const {
    assignmentId,
    isLoading,
    effectiveReadOnly,
    feedbackByQuestionId,
    getQuestionStatus,
    parseContent,
    invalidateQueries,
    approveMutation,
    rejectMutation,
    regenerateMutation,
    generateOneMutation,
    batchProgress,
    isGeneratingAll,
  } = feedback;

  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  // Close more menu when clicking outside
  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-more-menu]")) setMenuOpen(false);
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [menuOpen]);

  const status = getQuestionStatus(question.id);
  const fb = feedbackByQuestionId.get(question.id);
  const content = parseContent(fb?.activeContentJson);
  const editingInitialContent: QuestionExplanationContent = content ?? {
    explanation: fb?.activeContentJson || "",
  };
  const generatingThis =
    generateOneMutation.isPending &&
    generateOneMutation.variables === question.id;

  const closeReject = () => {
    setRejecting(false);
    setRejectReason("");
  };

  return (
    <section
      aria-label={t("aiFeedback.tabAiFeedback")}
      className="grid min-w-0 gap-3 rounded-xl border border-line bg-surface-muted/50 p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <MessageSquare className="size-4 text-brand-600" aria-hidden="true" />
          <h3 className="m-0 text-sm font-bold text-ink">
            {t("aiFeedback.tabAiFeedback")}
          </h3>
          {!isLoading && status === "approved" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="size-3 text-emerald-600" />
              <span>{t("aiFeedback.statusApproved")}</span>
            </span>
          )}
          {!isLoading && status === "pending" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">
              <Clock className="size-3 text-blue-600" />
              <span>{t("aiFeedback.statusPending")}</span>
            </span>
          )}
          {!isLoading && status === "failed" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
              <AlertTriangle className="size-3 text-red-600" />
              <span>{t("aiFeedback.filterFailed")}</span>
            </span>
          )}
          {!isLoading && status === "none" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-xs font-semibold text-ink-muted">
              <CircleDashed className="size-3" />
              <span>{t("aiFeedback.filterNone")}</span>
            </span>
          )}
        </div>

        {!isLoading && (
          <div className="flex items-center gap-1.5" data-more-menu>
            {status === "none" || status === "failed" ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={MessageSquare}
                  isLoading={generatingThis}
                  disabled={
                    effectiveReadOnly ||
                    generateOneMutation.isPending ||
                    isGeneratingAll ||
                    batchProgress !== null
                  }
                  onClick={() => generateOneMutation.mutate(question.id)}
                >
                  {status === "failed"
                    ? t("aiFeedback.regenerate")
                    : t("aiFeedback.generateFeedback")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={Pencil}
                  disabled={effectiveReadOnly}
                  onClick={() => setEditing(true)}
                >
                  {t("aiFeedback.writeManual")}
                </Button>
              </>
            ) : (
              <>
                {status === "pending" && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    icon={Check}
                    disabled={effectiveReadOnly}
                    onClick={() => approveMutation.mutate(question.id)}
                  >
                    {t("aiFeedback.approve")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={Pencil}
                  disabled={effectiveReadOnly}
                  onClick={() => setEditing(true)}
                >
                  {t("aiFeedback.edit")}
                </Button>

                <div className="relative">
                  <button
                    type="button"
                    aria-label={t("aiFeedback.moreActions")}
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((open) => !open)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-line bg-white text-ink-muted transition hover:bg-surface-muted hover:text-ink"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 top-full z-20 mt-1 grid min-w-44 gap-0.5 rounded-lg border border-line bg-white p-1 shadow-lg">
                      <button
                        type="button"
                        disabled={
                          effectiveReadOnly ||
                          (regenerateMutation.isPending &&
                            regenerateMutation.variables?.qId === question.id)
                        }
                        onClick={() => {
                          setMenuOpen(false);
                          regenerateMutation.mutate({
                            qId: question.id,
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
                          setMenuOpen(false);
                          setHistoryOpen(true);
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
                          setMenuOpen(false);
                          setRejecting(true);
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
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 className="size-4 animate-spin text-brand-600" />
          <span>{t("aiFeedback.loadingStatus")}</span>
        </div>
      ) : status === "failed" ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
          <span>{t("aiFeedback.failedAlert")}</span>
        </div>
      ) : status === "none" ? (
        <div className="grid gap-1">
          <p className="m-0 text-xs italic text-ink-muted">
            {t("aiFeedback.noneNotice")}
          </p>
          {fb?.status === "Rejected" && fb.rejectionReason && (
            <p className="m-0 text-xs text-ink-muted">
              {t("aiFeedback.rejectionNote", { reason: fb.rejectionReason })}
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
            Object.keys(content.incorrectOptionExplanations).length > 0 && (
              <ul className="m-0 grid list-disc gap-1 pl-4 text-xs leading-5 marker:text-ink-subtle">
                {Object.entries(content.incorrectOptionExplanations).map(
                  ([k, v]) => (
                    <li key={k}>
                      <b className="font-semibold">({k})</b> {v}
                    </li>
                  ),
                )}
              </ul>
            )}
        </div>
      ) : null}

      <AiExplanationBulkBar feedback={feedback} busy={busy} />

      {editing && (
        <EditFeedbackModal
          isOpen
          questionId={question.id}
          initialContent={editingInitialContent}
          questionKind={question.kind}
          availableOptions={question.options}
          acceptedAnswers={question.acceptedAnswers}
          onClose={() => setEditing(false)}
          onSave={async (updatedJson) => {
            await aiFeedbackApi.updateFeedback(
              assignmentId,
              question.id,
              updatedJson,
            );
            invalidateQueries();
            notify.success(t("aiFeedback.successUpdated"));
            setEditing(false);
          }}
        />
      )}

      {historyOpen && (
        <FeedbackHistoryModal
          isOpen
          assignmentId={assignmentId}
          questionId={question.id}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      <Modal
        open={rejecting}
        onClose={closeReject}
        title={t("aiFeedback.rejectModalTitle")}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={closeReject}>
              {t("aiFeedback.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={rejectMutation.isPending}
              isLoading={rejectMutation.isPending}
              onClick={() =>
                rejectMutation.mutate(
                  { qId: question.id, reason: rejectReason.trim() },
                  { onSuccess: closeReject },
                )
              }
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
    </section>
  );
}
