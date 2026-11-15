import React, { useState } from "react";
import { Modal, Button } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import type { QuestionExplanationContent } from "@/features/exercises/types";
import { Edit3, Plus, Trash2 } from "lucide-react";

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
      setError(`Option ${trimmed} already exists.`);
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
      setError("Explanation cannot be empty.");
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
      const msg = err instanceof Error ? err.message : "Failed to save feedback";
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
          <span>Edit Educational Feedback — Question {questionId}</span>
        </div>
      }
    >
      <div className="space-y-4 max-h-[72vh] overflow-y-auto p-1">
        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <div>
          <label className="block text-xs font-bold text-ink mb-1">
            Correct Answer Explanation *
          </label>
          <AutoGrowTextarea
            value={explanation}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setExplanation(e.target.value)
            }
            placeholder="Explain clearly why the correct answer is right..."
            className="w-full text-sm"
            rows={3}
          />
        </div>

        {/* Incorrect Options Explanations */}
        {questionKind !== "Essay" && (
          <div className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-ink">
                Why Wrong Options Are Incorrect (Optional)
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
                  Add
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
                          Option {optKey}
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
                        placeholder={`Explain why choosing Option ${optKey} is incorrect...`}
                        className="w-full text-xs"
                        rows={2}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted italic">
                No wrong option explanations configured yet. Enter an option letter above and click Add.
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-line">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save Changes"}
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
