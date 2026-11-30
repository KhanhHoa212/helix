import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Field, Modal, fieldControlClassName } from "@/components/ui";
import { ApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import type { SelfStudyReportReason } from "../types";

const REASONS: SelfStudyReportReason[] = [
  "WrongAnswer",
  "Ambiguous",
  "BadExplanation",
  "Typo",
  "Other",
];

const MAX_NOTE = 500;

interface ReportQuestionDialogProps {
  itemId: number;
  onClose: () => void;
  /** Called once the question counts as reported, including when it already was. */
  onReported: (itemId: number) => void;
}

export function ReportQuestionDialog({
  itemId,
  onClose,
  onReported,
}: ReportQuestionDialogProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<SelfStudyReportReason>("WrongAnswer");
  const [note, setNote] = useState("");

  const send = useMutation({
    mutationFn: () => selfStudyApi.report(itemId, reason, note),
    onSuccess: () => {
      toast.success(t("selfStudy:report.sent"));
      onReported(itemId);
      onClose();
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      if (
        error instanceof ApiError &&
        error.code === "SELF_STUDY_ALREADY_REPORTED"
      ) {
        onReported(itemId);
        onClose();
      }
    },
  });

  return (
    <Modal
      open
      size="sm"
      title={t("selfStudy:report.title")}
      description={t("selfStudy:report.body")}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("selfStudy:report.cancel")}
          </Button>
          <Button isLoading={send.isPending} onClick={() => send.mutate()}>
            {t("selfStudy:report.send")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="sr-only">{t("selfStudy:report.title")}</legend>
          {REASONS.map((value) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2.5 text-sm text-ink"
            >
              <input
                type="radio"
                name="self-study-report-reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
              />
              {t(`selfStudy:report.reasons.${value}`)}
            </label>
          ))}
        </fieldset>
        <Field label={t("selfStudy:report.note")}>
          <textarea
            className={fieldControlClassName}
            rows={3}
            maxLength={MAX_NOTE}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
