import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { RotateCw } from "lucide-react";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast as notify } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import type { SubmissionAiFeedback } from "@/features/submissions/types";

interface MentorAiReEvaluateControlProps {
  submissionId: number;
  aiFeedback: SubmissionAiFeedback;
  /** Lets the parent restart its polling after a new evaluation was requested. */
  onReEvaluationRequested?: () => void;
}

/**
 * Lets the assigned mentor request a new Vietnamese AI evaluation while the feedback has not been
 * released to the student. Essay AI feedback is always written in Vietnamese.
 */
export const MentorAiReEvaluateControl: React.FC<
  MentorAiReEvaluateControlProps
> = ({ submissionId, aiFeedback, onReEvaluationRequested }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const released = aiFeedback.reviewStatus === "Approved";
  const finished =
    aiFeedback.generationStatus === "Generated" ||
    aiFeedback.generationStatus === "Failed";
  const canReEvaluate = !released && finished;

  const mutation = useMutation({
    mutationFn: () => submissionAiFeedbackApi.reEvaluate(submissionId, "vi"),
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
      {released ? (
        <span className="text-ink-muted">{t("aiFeedback.reEvalReleased")}</span>
      ) : (
        <>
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
        title={t("aiFeedback.reEvalConfirmTitle", {
          language: t("aiFeedback.languageVi"),
        })}
        description={t("aiFeedback.reEvalConfirmDesc", {
          language: t("aiFeedback.languageVi"),
        })}
        confirmLabel={t("aiFeedback.reEvalButton")}
        cancelLabel={t("aiFeedback.cancel")}
        tone="primary"
        busy={mutation.isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => mutation.mutate()}
      />
    </div>
  );
};
