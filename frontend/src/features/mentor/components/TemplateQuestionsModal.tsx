import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  FileQuestion,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { exerciseTemplatesApi } from "@/features/exercises/api/exerciseTemplatesApi";
import type {
  ExerciseDraft,
  ExerciseOption,
  ExerciseQuestion,
  QuestionKind,
} from "@/features/exercises/types";
import type { ExerciseTemplateDetail } from "@/features/exercises/types/template";
import { normalizeApiError } from "@/shared/api/apiError";
import { ErrorState } from "@/components/common/AsyncStates";
import { Button } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";

interface TemplateQuestionsModalProps {
  templateId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

const DEFAULT_DRAFT: ExerciseDraft = {
  questions: [],
  reviewedPages: [],
  coverageNotes: "",
};

function parseInitialDraft(draftJson?: string | null): ExerciseDraft {
  if (!draftJson) return DEFAULT_DRAFT;
  try {
    const parsed = JSON.parse(draftJson);
    return {
      questions: parsed.questions || [],
      reviewedPages: parsed.reviewedPages || [],
      coverageNotes: parsed.coverageNotes || "",
    };
  } catch {
    return DEFAULT_DRAFT;
  }
}

export function TemplateQuestionsModal({
  templateId,
  isOpen,
  onClose,
  onUpdated,
}: TemplateQuestionsModalProps) {
  const {
    data: detail,
    isLoading,
    error,
    refetch,
  } = useQuery<ExerciseTemplateDetail>({
    queryKey: ["exercise-template", templateId],
    queryFn: () => exerciseTemplatesApi.get(templateId!),
    enabled: isOpen && !!templateId,
  });

  if (!isOpen || !templateId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative flex flex-col w-full max-w-4xl h-[85vh] rounded-lg border border-line bg-surface shadow-2xl overflow-hidden">
        {error ? (
          <div className="p-6 space-y-4">
            <ErrorState
              error={normalizeApiError(error)}
              onRetry={() => void refetch()}
            />
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : isLoading || !detail ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
          </div>
        ) : (
          <TemplateQuestionsEditor
            key={`${detail.id}-${detail.updatedAt}`}
            detail={detail}
            onClose={onClose}
            onUpdated={onUpdated}
            onRefetch={() => void refetch()}
          />
        )}
      </div>
    </div>
  );
}

interface TemplateQuestionsEditorProps {
  detail: ExerciseTemplateDetail;
  onClose: () => void;
  onUpdated: () => void;
  onRefetch: () => void;
}

function TemplateQuestionsEditor({
  detail,
  onClose,
  onUpdated,
  onRefetch,
}: TemplateQuestionsEditorProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [draft, setDraft] = useState<ExerciseDraft>(() =>
    parseInitialDraft(detail.draftJson),
  );
  const [templateTitle, setTemplateTitle] = useState(detail.title);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const currentQ = draft.questions[selectedIdx];

  const handleAddQuestion = () => {
    const newQ: ExerciseQuestion = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: "SingleChoice",
      prompt: "Enter question prompt here...",
      context: "",
      options: [
        { id: "A", text: "Option A" },
        { id: "B", text: "Option B" },
        { id: "C", text: "Option C" },
        { id: "D", text: "Option D" },
      ],
      acceptedAnswers: ["A"],
      points: 1,
      sourcePage: 1,
      reviewed: true,
      image: null,
      explanation: "",
    };

    setDraft((prev) => ({
      ...prev,
      questions: [...prev.questions, newQ],
    }));
    setSelectedIdx(draft.questions.length);
  };

  const handleDeleteQuestion = (idx: number) => {
    setDraft((prev) => {
      const next = prev.questions.filter((_, i) => i !== idx);
      return { ...prev, questions: next };
    });
    if (selectedIdx >= draft.questions.length - 1) {
      setSelectedIdx(Math.max(0, draft.questions.length - 2));
    }
  };

  const handleUpdateCurrentQ = (
    updater: (prevQ: ExerciseQuestion) => ExerciseQuestion,
  ) => {
    if (!currentQ) return;
    setDraft((prev) => {
      const updated = [...prev.questions];
      updated[selectedIdx] = updater(currentQ);
      return { ...prev, questions: updated };
    });
  };

  const handleSave = async () => {
    if (!templateTitle.trim()) {
      setSaveError("Template title cannot be empty.");
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      await exerciseTemplatesApi.update(detail.id, {
        title: templateTitle.trim(),
        skillAreaId: detail.skillAreaId,
        draftJson: JSON.stringify(draft),
        expectedUpdatedAt: detail.updatedAt,
      });

      toast.success("Template questions saved successfully!");
      onUpdated();
      onRefetch();
    } catch (err) {
      setSaveError(
        normalizeApiError(err, "Failed to save template changes.").message,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5 bg-surface shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <FileQuestion className="h-4 w-4" />
          </div>
          <div>
            <input
              type="text"
              value={templateTitle}
              onChange={(e) => setTemplateTitle(e.target.value)}
              placeholder="Template Title"
              className="text-sm font-semibold text-ink bg-transparent border-b border-transparent hover:border-line focus:border-brand-500 focus:outline-none transition-colors px-1 -ml-1 rounded"
            />
            <p className="text-[11px] text-ink-muted">
              {detail.skillAreaName} • {draft.questions.length} Question
              {draft.questions.length !== 1 ? "s" : ""}
              {detail.sourceName
                ? ` • From: ${detail.sourceName}`
                : " • Custom Template"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-700 transition-colors disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Save Changes</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-alt hover:text-ink transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {saveError && (
        <div className="flex items-center gap-2 border-b border-danger-200 bg-danger-50 px-5 py-2 text-xs text-danger-700 shrink-0">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Modal Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: Questions List (30%) */}
        <div className="w-1/3 min-w-[220px] max-w-[280px] border-r border-line bg-surface-alt/30 flex flex-col">
          <div className="flex items-center justify-between p-3 border-b border-line bg-surface">
            <span className="text-xs font-semibold text-ink">Questions</span>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="flex items-center gap-1 rounded bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100 transition-colors"
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {draft.questions.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                No questions yet. Click "+ Add" to create your first question.
              </div>
            ) : (
              draft.questions.map((q, idx) => (
                <div
                  key={q.id || idx}
                  onClick={() => setSelectedIdx(idx)}
                  className={`group flex items-center justify-between rounded-md p-2.5 text-xs cursor-pointer transition-all ${
                    selectedIdx === idx
                      ? "bg-brand-50/80 border border-brand-200 text-brand-900 font-medium shadow-xs"
                      : "bg-surface hover:bg-surface-alt/70 border border-transparent text-ink"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="flex h-5 w-5 items-center justify-center rounded bg-surface border border-line text-[10px] font-bold text-ink shrink-0">
                      {idx + 1}
                    </span>
                    <div className="truncate">
                      <p className="truncate text-xs font-medium">
                        {q.prompt || "Untitled Question"}
                      </p>
                      <span className="text-[10px] text-ink-muted">
                        {q.kind}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteQuestion(idx);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-ink-muted hover:text-danger-600 transition-opacity"
                    title="Delete question"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column: Question Editor (70%) */}
        <div className="flex-1 overflow-y-auto p-6 bg-surface">
          {currentQ ? (
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-ink">
                    Question {selectedIdx + 1}
                  </span>
                  <span className="text-line">•</span>
                  <select
                    value={currentQ.kind}
                    onChange={(e) => {
                      const newKind = e.target.value as QuestionKind;
                      handleUpdateCurrentQ((prev) => ({
                        ...prev,
                        kind: newKind,
                        options:
                          newKind === "SingleChoice"
                            ? prev.options?.length
                              ? prev.options
                              : [
                                  { id: "A", text: "Option A" },
                                  { id: "B", text: "Option B" },
                                ]
                            : [],
                        acceptedAnswers:
                          newKind === "TrueFalse"
                            ? ["True"]
                            : prev.acceptedAnswers,
                      }));
                    }}
                    className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink focus:border-brand-500 focus:outline-none"
                  >
                    <option value="SingleChoice">Single Choice</option>
                    <option value="TrueFalse">True / False</option>
                    <option value="ShortAnswer">Short Answer</option>
                    <option value="FillBlank">Fill in the Blank</option>
                    <option value="Essay">Essay</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs text-ink-muted">Points:</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={currentQ.points || 1}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      handleUpdateCurrentQ((prev) => ({
                        ...prev,
                        points: val > 0 ? val : 1,
                      }));
                    }}
                    className="w-16 rounded border border-line bg-surface px-2 py-1 text-xs text-ink focus:border-brand-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Prompt */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">
                  Question Prompt / Stem
                </label>
                <AutoGrowTextarea
                  rows={3}
                  value={currentQ.prompt}
                  onChange={(e) =>
                    handleUpdateCurrentQ((prev) => ({
                      ...prev,
                      prompt: e.target.value,
                    }))
                  }
                  placeholder="Write the question prompt here..."
                  className="w-full rounded-md border border-line bg-surface p-2.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>

              {/* Context / Reading Passage (Optional) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">
                  Context / Reading Passage (Optional)
                </label>
                <AutoGrowTextarea
                  rows={2}
                  value={currentQ.context || ""}
                  onChange={(e) =>
                    handleUpdateCurrentQ((prev) => ({
                      ...prev,
                      context: e.target.value,
                    }))
                  }
                  placeholder="Optional passage or reference text..."
                  className="w-full rounded-md border border-line bg-surface p-2.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>

              {/* Answer Options based on Kind */}
              {currentQ.kind === "SingleChoice" && (
                <div className="space-y-3 pt-2 border-t border-line">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-ink">
                      Options & Correct Answer
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextChar = String.fromCharCode(
                          65 + (currentQ.options?.length || 0),
                        );
                        const newOpt: ExerciseOption = {
                          id: nextChar,
                          text: `Option ${nextChar}`,
                        };
                        handleUpdateCurrentQ((prev) => ({
                          ...prev,
                          options: [...(prev.options || []), newOpt],
                        }));
                      }}
                      className="flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:text-brand-700"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add Option</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {currentQ.options?.map((opt, optIdx) => {
                      const isCorrect = currentQ.acceptedAnswers?.includes(
                        opt.id,
                      );
                      return (
                        <div
                          key={opt.id || optIdx}
                          className="flex items-center gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCurrentQ((prev) => ({
                                ...prev,
                                acceptedAnswers: [opt.id],
                              }))
                            }
                            className={`flex h-5 w-5 items-center justify-center rounded-full border text-xs shrink-0 transition-colors ${
                              isCorrect
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-line bg-surface text-transparent hover:border-ink-muted"
                            }`}
                            title={
                              isCorrect ? "Correct answer" : "Mark as correct"
                            }
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center text-xs font-bold text-ink shrink-0">
                            {opt.id}.
                          </span>
                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) => {
                              const text = e.target.value;
                              handleUpdateCurrentQ((prev) => {
                                const nextOpts = [...prev.options];
                                nextOpts[optIdx] = { ...opt, text };
                                return { ...prev, options: nextOpts };
                              });
                            }}
                            className="flex-1 rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                          />
                          {currentQ.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                handleUpdateCurrentQ((prev) => ({
                                  ...prev,
                                  options: prev.options.filter(
                                    (_, i) => i !== optIdx,
                                  ),
                                  acceptedAnswers: prev.acceptedAnswers.filter(
                                    (a) => a !== opt.id,
                                  ),
                                }));
                              }}
                              className="p-1 text-ink-muted hover:text-danger-600 transition-colors"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {currentQ.kind === "TrueFalse" && (
                <div className="space-y-2 pt-2 border-t border-line">
                  <label className="text-xs font-semibold text-ink">
                    Correct Answer
                  </label>
                  <div className="flex gap-4">
                    {["True", "False"].map((val) => (
                      <label
                        key={val}
                        className="flex items-center gap-2 cursor-pointer text-xs text-ink font-medium"
                      >
                        <input
                          type="radio"
                          name={`tf-${currentQ.id}`}
                          checked={currentQ.acceptedAnswers?.includes(val)}
                          onChange={() =>
                            handleUpdateCurrentQ((prev) => ({
                              ...prev,
                              acceptedAnswers: [val],
                            }))
                          }
                          className="text-brand-600 focus:ring-brand-500"
                        />
                        <span>{val}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {(currentQ.kind === "ShortAnswer" ||
                currentQ.kind === "FillBlank") && (
                <div className="space-y-1.5 pt-2 border-t border-line">
                  <label className="text-xs font-semibold text-ink">
                    Accepted Answers (separated by semicolon)
                  </label>
                  <input
                    type="text"
                    value={currentQ.acceptedAnswers?.join("; ") || ""}
                    onChange={(e) => {
                      const answers = e.target.value
                        .split(";")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      handleUpdateCurrentQ((prev) => ({
                        ...prev,
                        acceptedAnswers: answers,
                      }));
                    }}
                    placeholder="e.g. answer 1; answer 2"
                    className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                  />
                </div>
              )}

              {currentQ.kind === "Essay" && (
                <div className="space-y-1.5 pt-2 border-t border-line">
                  <p className="text-xs text-ink-muted italic">
                    Essay questions require manual grading by the mentor. No
                    automatic answer key needed.
                  </p>
                </div>
              )}

              {/* Explanation */}
              <div className="space-y-1.5 pt-2 border-t border-line">
                <label className="text-xs font-semibold text-ink">
                  Explanation / Solution Guide (Optional)
                </label>
                <AutoGrowTextarea
                  rows={2}
                  value={currentQ.explanation || ""}
                  onChange={(e) =>
                    handleUpdateCurrentQ((prev) => ({
                      ...prev,
                      explanation: e.target.value,
                    }))
                  }
                  placeholder="Explain why this answer is correct..."
                  className="w-full rounded-md border border-line bg-surface p-2.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center text-xs text-ink-muted">
              <FileQuestion className="h-8 w-8 text-ink-muted mb-2 opacity-50" />
              <p className="font-medium text-ink">Select a question to edit</p>
              <p className="mt-1">
                Or click "+ Add" on the left to create a new question.
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
