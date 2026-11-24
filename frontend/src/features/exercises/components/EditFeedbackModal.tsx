import React, { useState } from "react";
import { Modal, Button } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import type { QuestionExplanationContent } from "@/features/exercises/types";
import { Edit3, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "@/shared/i18n";

interface EditFeedbackModalProps {
  questionId: string;
  initialContent: QuestionExplanationContent;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedJson: string) => Promise<void>;
  questionKind?: string;
  availableOptions?: { id: string; text?: string }[];
  acceptedAnswers?: string[];
}

const EditFeedbackForm: React.FC<EditFeedbackModalProps> = ({
  questionId,
  initialContent,
  isOpen,
  onClose,
  onSave,
  questionKind,
  availableOptions,
  acceptedAnswers = [],
}) => {
  const { t } = useTranslation();
  const [translation, setTranslation] = useState(
    initialContent.translation || "",
  );
  const [explanation, setExplanation] = useState(
    initialContent.explanation || "",
  );

  // Initialize incorrect options with existing or candidate wrong options
  const [incorrectOptions, setIncorrectOptions] = useState<
    Record<string, string>
  >(() => {
    if (
      initialContent.incorrectOptionExplanations &&
      Object.keys(initialContent.incorrectOptionExplanations).length > 0
    ) {
      return { ...initialContent.incorrectOptionExplanations };
    }
    // Pre-populate candidate wrong options from availableOptions if MCQ/SingleChoice
    if (
      availableOptions &&
      availableOptions.length > 0 &&
      questionKind !== "Essay" &&
      questionKind !== "FillBlank"
    ) {
      const initialMap: Record<string, string> = {};
      for (const opt of availableOptions) {
        if (!acceptedAnswers.includes(opt.id)) {
          initialMap[opt.id] = "";
        }
      }
      return initialMap;
    }
    return {};
  });

  const [newOptionKey, setNewOptionKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddOption = () => {
    const trimmed = newOptionKey.trim().toUpperCase();
    if (!trimmed) return;
    if (incorrectOptions[trimmed] !== undefined) {
      setError(t("aiFeedback.alreadyExists", { key: trimmed }));
      return;
    }
    setIncorrectOptions((prev) => ({ ...prev, [trimmed]: "" }));
    setNewOptionKey("");
    setError(null);
  };

  const handleRemoveOption = (key: string) => {
    setIncorrectOptions((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSave = async () => {
    if (!explanation.trim()) {
      setError(t("aiFeedback.cannotBeEmpty"));
      return;
    }

    setSaving(true);
    setError(null);
    try {
      // Filter out empty wrong option strings
      const cleanedIncorrectOptions: Record<string, string> = {};
      for (const [key, val] of Object.entries(incorrectOptions)) {
        if (val.trim()) {
          cleanedIncorrectOptions[key] = val.trim();
        }
      }

      const payload: QuestionExplanationContent = {
        ...(translation.trim() ? { translation: translation.trim() } : {}),
        explanation: explanation.trim(),
        incorrectOptionExplanations:
          Object.keys(cleanedIncorrectOptions).length > 0
            ? cleanedIncorrectOptions
            : undefined,
        ...(questionKind === "Essay"
          ? {
              scoringGuide: initialContent.scoringGuide,
              keyExpectedPoints: initialContent.keyExpectedPoints,
              commonStudentErrors: initialContent.commonStudentErrors,
              feedbackGuidance: initialContent.feedbackGuidance,
            }
          : {}),
      };

      await onSave(JSON.stringify(payload));
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("aiFeedback.loadError", { error: "Save failed" });
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const hasOptions = Object.keys(incorrectOptions).length > 0;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <Edit3 size={18} className="text-brand-600" />
          <span>{t("aiFeedback.editModalTitle", { id: questionId })}</span>
        </div>
      }
    >
      <div className="space-y-4 max-h-[72vh] overflow-y-auto p-1">
        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {questionKind !== "Essay" && questionKind !== "FillBlank" && (
          <div>
            <label className="block text-xs font-bold text-ink mb-1">
              {t("aiFeedback.translationFieldLabel")}
            </label>
            <AutoGrowTextarea
              value={translation}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setTranslation(e.target.value)
              }
              placeholder={t("aiFeedback.translationFieldLabel")}
              className="w-full rounded-lg border border-line-dark bg-white px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              rows={2}
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-ink mb-1">
            {t("aiFeedback.correctExplanationLabel")}
          </label>
          <AutoGrowTextarea
            value={explanation}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setExplanation(e.target.value)
            }
            placeholder={t("aiFeedback.explanationTitle")}
            className="w-full rounded-lg border border-line-dark bg-white px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15"
            rows={3}
          />
        </div>

        {/* Incorrect Options Explanations */}
        {questionKind !== "Essay" && (
          <div className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-ink">
                {t("aiFeedback.wrongOptionsLabel")}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newOptionKey}
                  onChange={(e) => setNewOptionKey(e.target.value)}
                  placeholder="e.g. B"
                  className="w-14 rounded-md border border-line bg-surface px-2 py-1 text-xs uppercase"
                  maxLength={5}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  icon={Plus}
                  onClick={handleAddOption}
                  className="text-xs h-7 px-2"
                >
                  {t("aiFeedback.addOption")}
                </Button>
              </div>
            </div>

            {hasOptions ? (
              <div className="space-y-2 pt-1">
                {Object.entries(incorrectOptions).map(([optKey, optText]) => {
                  const optDetail = availableOptions?.find((o) => o.id === optKey);
                  return (
                    <div
                      key={optKey}
                      className="rounded-lg border border-line bg-surface p-2.5 space-y-1 shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-brand-800">
                          {t("aiFeedback.optionLabel", { key: optKey })}
                          {optDetail?.text ? `: "${optDetail.text}"` : ""}:
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(optKey)}
                          className="text-ink-muted hover:text-red-600 transition-colors cursor-pointer p-0.5"
                          title="Remove option explanation"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <AutoGrowTextarea
                        value={optText}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                          setIncorrectOptions((prev) => ({
                            ...prev,
                            [optKey]: e.target.value,
                          }))
                        }
                        placeholder={t("aiFeedback.wrongOptionsTitle")}
                        className="w-full rounded-lg border border-line-dark bg-white px-2.5 py-1.5 text-xs text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                        rows={2}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted italic">
                {t("aiFeedback.wrongOptionsTitle")}
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-line">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t("aiFeedback.cancel")}
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? t("aiFeedback.saving") : t("aiFeedback.saveFeedback")}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export const EditFeedbackModal: React.FC<EditFeedbackModalProps> = (props) => {
  if (!props.isOpen) return null;
  return (
    <EditFeedbackForm
      key={`${props.questionId}-${props.isOpen}`}
      {...props}
    />
  );
};
