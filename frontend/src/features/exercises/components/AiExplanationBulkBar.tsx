import { useState } from "react";
import { CheckCheck, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useTranslation } from "@/shared/i18n";
import type { ExerciseAiFeedbackState } from "@/features/exercises/hooks/useExerciseAiFeedback";

export function AiExplanationBulkBar({
  feedback,
  busy = false,
}: {
  feedback: ExerciseAiFeedbackState;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const {
    counts,
    isLoading,
    effectiveReadOnly,
    isGeneratingAll,
    isApprovingAll,
    handleGenerateAll,
    handleApproveAllPending,
  } = feedback;
  const [confirmApproveAllOpen, setConfirmApproveAllOpen] = useState(false);
  const [confirmGenerateAllOpen, setConfirmGenerateAllOpen] = useState(false);

  const {
    total,
    approved,
    pending,
    failed,
    none,
    generatable,
    needsReview,
    bulkApprovable,
  } = counts;
  if (total === 0) return null;

  const disabled = effectiveReadOnly || busy;
  const bulkRunning = isGeneratingAll || isApprovingAll;

  return (
    <section
      aria-label={t("aiFeedback.wholeExercise", { count: total })}
      className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-3 border-t border-line pt-3"
    >
      <div className="grid min-w-[12rem] flex-1 gap-1.5">
        <p className="m-0 text-xs font-semibold text-ink">
          {t("aiFeedback.wholeExercise", { count: total })}
        </p>
        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <span
            className="h-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${(approved / total) * 100}%` }}
          />
          <span
            className="h-full bg-blue-600 transition-all duration-300"
            style={{ width: `${(pending / total) * 100}%` }}
          />
          <span
            className="h-full bg-red-600 transition-all duration-300"
            style={{ width: `${(failed / total) * 100}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
          <span>
            <b className="text-emerald-700">{approved}</b>{" "}
            {t("aiFeedback.countApproved", { count: "" }).trim()}
          </span>
          <span>
            <b className="text-blue-700">{pending}</b>{" "}
            {t("aiFeedback.countPending", { count: "" }).trim()}
          </span>
          <span>
            <b className="text-red-700">{failed}</b>{" "}
            {t("aiFeedback.countFailed", { count: "" }).trim()}
          </span>
          <span>
            <b className="text-ink">{none}</b>{" "}
            {t("aiFeedback.countNone", { count: "" }).trim()}
          </span>
        </div>
      </div>

      <div className="grid w-full gap-1.5 sm:w-auto">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full sm:w-auto"
            icon={MessageSquare}
            disabled={disabled || isLoading || bulkRunning || generatable === 0}
            isLoading={isGeneratingAll}
            onClick={() => setConfirmGenerateAllOpen(true)}
          >
            {t("aiFeedback.generateAllButton", { count: generatable })}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="w-full sm:w-auto"
            icon={CheckCheck}
            disabled={
              disabled || isLoading || bulkRunning || bulkApprovable === 0
            }
            isLoading={isApprovingAll}
            onClick={() => setConfirmApproveAllOpen(true)}
          >
            {t("aiFeedback.approveAll", { count: bulkApprovable })}
          </Button>
        </div>
        {needsReview > 0 && (
          <p className="m-0 text-[11px] leading-4 text-ink-muted">
            {t("aiFeedback.needsRegenerateNote", { count: needsReview })}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmApproveAllOpen}
        title={t("aiFeedback.confirmApproveAllTitle", {
          count: bulkApprovable,
        })}
        description={t("aiFeedback.confirmApproveAllDesc")}
        confirmLabel={t("aiFeedback.approveAll", { count: bulkApprovable })}
        cancelLabel={t("aiFeedback.cancel")}
        onConfirm={() => {
          setConfirmApproveAllOpen(false);
          void handleApproveAllPending();
        }}
        onCancel={() => setConfirmApproveAllOpen(false)}
      />

      <ConfirmDialog
        open={confirmGenerateAllOpen}
        title={t("aiFeedback.confirmGenerateAllTitle", { count: generatable })}
        description={t("aiFeedback.confirmRegenerateAllDesc")}
        confirmLabel={t("aiFeedback.generateFeedback")}
        cancelLabel={t("aiFeedback.cancel")}
        onConfirm={() => {
          setConfirmGenerateAllOpen(false);
          void handleGenerateAll();
        }}
        onCancel={() => setConfirmGenerateAllOpen(false)}
      />
    </section>
  );
}
