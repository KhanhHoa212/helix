import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge, Button } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { RotateCw } from "lucide-react";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast as notify } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import type { SubmissionAiFeedback } from "@/features/submissions/types";

type Language = "vi" | "en";

interface MentorAiReEvaluateControlProps {
  submissionId: number;
  aiFeedback: SubmissionAiFeedback;
  /** Lets the parent restart its polling after a new evaluation was requested. */
  onReEvaluationRequested?: () => void;
}

/**
 * Shows the language the AI feedback was written in and lets the assigned mentor request a new
 * evaluation in the other language while the feedback has not been released to the student.
 */
export const MentorAiReEvaluateControl: React.FC<MentorAiReEvaluateControlProps> = ({
  submissionId,
  aiFeedback,
  onReEvaluationRequested,
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const currentLanguage: Language = aiFeedback.language === "en" ? "en" : "vi";
  const [target, setTarget] = React.useState<Language>(
    currentLanguage === "en" ? "vi" : "en",
  );
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const languageName = (code: Language) =>
    code === "vi" ? t("aiFeedback.languageVi") : t("aiFeedback.languageEn");

  const released = aiFeedback.reviewStatus === "Approved";
  const finished =
    aiFeedback.generationStatus === "Generated" ||
    aiFeedback.generationStatus === "Failed";
  const canReEvaluate = !released && finished;

  const mutation = useMutation({
    mutationFn: (language: Language) =>
      submissionAiFeedbackApi.reEvaluate(submissionId, language),
    onSuccess: (data) => {
      queryClient.setQueryData(["submission-ai-feedback", submissionId], data);
      void queryClient.invalidateQueries({
        queryKey: ["submission-ai-feedback", submissionId],
      });
      onReEvaluationRequested?.();
      setConfirmOpen(false);
      notify.success(t("aiFeedback.reEvalStarted"));
    },
    onError: (error: unknown) => {
      setConfirmOpen(false);
      notify.error(normalizeApiError(error).message);
    },
  });

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {aiFeedback.language && (
        <Badge tone="neutral" className="text-[10px] font-bold">
          {t("aiFeedback.writtenIn", { language: languageName(currentLanguage) })}
        </Badge>
      )}
      {released ? (
        <span className="text-ink-muted">{t("aiFeedback.reEvalReleased")}</span>
      ) : (
        <>
          <label className="font-semibold text-ink-muted" htmlFor={`ai-reeval-${submissionId}`}>
            {t("aiFeedback.reEvalLabel")}
          </label>
          <select
            id={`ai-reeval-${submissionId}`}
            value={target}
            disabled={!canReEvaluate || mutation.isPending}
            onChange={(event) => setTarget(event.target.value as Language)}
            className="rounded-lg border border-line bg-surface px-2 py-1 text-xs"
          >
            <option value="vi">{t("aiFeedback.languageVi")}</option>
            <option value="en">{t("aiFeedback.languageEn")}</option>
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={RotateCw}
            disabled={!canReEvaluate || mutation.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            {t("aiFeedback.reEvalButton")}
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirmOpen}
        title={t("aiFeedback.reEvalConfirmTitle", { language: languageName(target) })}
        description={t("aiFeedback.reEvalConfirmDesc", { language: languageName(target) })}
        confirmLabel={t("aiFeedback.reEvalButton")}
        cancelLabel={t("aiFeedback.cancel")}
        tone="primary"
        busy={mutation.isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => mutation.mutate(target)}
      />
    </div>
  );
};
