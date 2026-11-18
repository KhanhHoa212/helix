import { useState } from "react";
import {
  CheckCircle2,
  Filter,
  Flame,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { Button, Card } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { statedLevel } from "../utils/studentLevel";
import type {
  AiWorkoutQuestion,
  StudentAiContextSummary,
  WorkoutAnswerResultItem,
  WorkoutMasteryUpdateSummary,
  WorkoutMode,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiSkillWorkoutViewProps {
  context: StudentAiContextSummary | null;
  questions: AiWorkoutQuestion[];
  isGenerating: boolean;
  currentMode: WorkoutMode;
  fromSessionId?: number | null;
  onChangeMode: (mode: WorkoutMode) => void;
  onClearSessionFilter?: () => void;
  onRegenerate: () => void;
  onSubmitResults: (
    results: WorkoutAnswerResultItem[],
  ) => Promise<WorkoutMasteryUpdateSummary | null>;
}

const WORKOUT_MODES: {
  id: WorkoutMode;
  label: string;
  badge: string;
  icon: typeof Sparkles;
}[] = [
  {
    id: "adaptive_mix",
    label: "Adaptive Mix",
    badge: "Recommended",
    icon: Sparkles,
  },
  {
    id: "direct_errors",
    label: "Direct Mistakes",
    badge: "Targeted",
    icon: Target,
  },
  {
    id: "similar_patterns",
    label: "Similar Patterns",
    badge: "Mastery",
    icon: RefreshCw,
  },
];

export function AiSkillWorkoutView({
  context,
  questions,
  isGenerating,
  currentMode,
  fromSessionId,
  onChangeMode,
  onClearSessionFilter,
  onRegenerate,
  onSubmitResults,
}: AiSkillWorkoutViewProps) {
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<string, string>
  >({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [hasSubmittedThisSet, setHasSubmittedThisSet] = useState(false);
  const [submissionSummary, setSubmissionSummary] =
    useState<WorkoutMasteryUpdateSummary | null>(null);

  const handleSelectOption = (questionId: string, optionId: string) => {
    if (revealedIds[questionId]) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  const handleCheckAnswer = async (questionId: string) => {
    if (!selectedAnswers[questionId]) return;

    const nextRevealed = { ...revealedIds, [questionId]: true };
    setRevealedIds(nextRevealed);

    // Check if this action completes all questions
    const allChecked =
      questions.length > 0 &&
      questions.every((q) => q.id === questionId || nextRevealed[q.id]);

    if (allChecked && !hasSubmittedThisSet) {
      setHasSubmittedThisSet(true);

      const mistakeItems: WorkoutAnswerResultItem[] = questions
        .filter((q) => Boolean(q.mistakeId))
        .map((q) => {
          const picked = selectedAnswers[q.id];
          const isCorrect = Boolean(picked && q.acceptedAnswers.includes(picked));
          return {
            mistakeId: q.mistakeId!,
            isCorrect,
          };
        });

      if (mistakeItems.length > 0) {
        try {
          const summary = await onSubmitResults(mistakeItems);
          if (summary) {
            setSubmissionSummary(summary);
          }
        } catch {
          // Handled in caller
        }
      }
    }
  };

  const handleResetForNewSet = () => {
    setSelectedAnswers({});
    setRevealedIds({});
    setHasSubmittedThisSet(false);
    setSubmissionSummary(null);
    onRegenerate();
  };

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Header & Mode Selector Card */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-700 flex items-center gap-1.5">
                <Target size={13} /> WEAKNESS WORKOUT
              </span>
              <h3 className="text-lg font-extrabold text-brand-950">
                Strengthening: {context?.weakestSkill?.name || "Targeted Grammar & Vocabulary"}
                {statedLevel(context) ? ` (${statedLevel(context)})` : ""}
              </h3>
              <p className="text-xs text-ink-muted">
                Practice errors from your speaking sessions and conquer recurring patterns.
              </p>
            </div>

            <Button
              variant="secondary"
              icon={RefreshCw}
              disabled={isGenerating}
              onClick={handleResetForNewSet}
            >
              {isGenerating ? "Generating..." : "New 5-Question Set"}
            </Button>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
            <span className="text-xs font-bold text-ink-muted flex items-center gap-1 mr-1">
              <Filter size={13} /> Mode:
            </span>
            {WORKOUT_MODES.map((m) => {
              const active = currentMode === m.id;
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (currentMode !== m.id) {
                      onChangeMode(m.id);
                      setSelectedAnswers({});
                      setRevealedIds({});
                      setHasSubmittedThisSet(false);
                      setSubmissionSummary(null);
                    }
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                    active
                      ? "border-brand-600 bg-brand-50 text-brand-950 shadow-2xs"
                      : "border-line bg-white text-ink-muted hover:border-brand-300 hover:text-ink",
                  )}
                >
                  <Icon size={14} className={active ? "text-brand-600" : "text-ink-muted"} />
                  <span>{m.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 text-[10px]",
                      active
                        ? "bg-brand-200/80 text-brand-900"
                        : "bg-surface-muted text-ink-muted",
                    )}
                  >
                    {m.badge}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Source Session Filter Indicator */}
          {fromSessionId && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50/80 border border-amber-200 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2 text-amber-900 font-semibold">
                <Flame size={14} className="text-amber-600 shrink-0" />
                <span>
                  Focusing on errors from Speaking Session #{fromSessionId}
                </span>
              </div>
              {onClearSessionFilter && (
                <button
                  type="button"
                  onClick={onClearSessionFilter}
                  className="flex items-center gap-1 text-[11px] font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer"
                >
                  <X size={12} /> Clear filter
                </button>
              )}
            </div>
          )}
        </div>

        {/* Completion & Mastery Banner */}
        {submissionSummary && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-5 shadow-xs animate-in fade-in duration-300">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-xs">
                <Trophy size={20} />
              </div>
              <div className="space-y-1 flex-1">
                <h4 className="text-sm font-extrabold text-emerald-950">
                  Workout Completed!
                </h4>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  You reviewed {submissionSummary.totalSubmitted} mistake(s).{" "}
                  {submissionSummary.masteredCount > 0 ? (
                    <strong>
                      {submissionSummary.masteredCount} rule(s) mastered!
                    </strong>
                  ) : (
                    "Keep practicing to solidify these patterns."
                  )}
                </p>

                {submissionSummary.newlyMasteredTags?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-bold text-emerald-900">
                      Mastered:
                    </span>
                    {submissionSummary.newlyMasteredTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-emerald-200/90 px-2 py-0.5 text-[11px] font-extrabold text-emerald-950"
                      >
                        ✓ {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Loading State */}
        {isGenerating && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-white p-12 text-center shadow-xs">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-900 text-white">
              <DolphinSpinner size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                AI is crafting your tailored workout...
              </h4>
              <p className="text-xs text-ink-muted">
                Synthesizing speaking mistakes into personalized challenge questions.
              </p>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!isGenerating && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line bg-white/70 p-12 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-800">
              <Sparkles size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                Ready to strengthen your grammar &amp; vocabulary?
              </h4>
              <p className="text-xs text-ink-muted">
                Click below to generate a targeted 5-question workout set.
              </p>
            </div>
            <Button
              variant="primary"
              icon={RefreshCw}
              onClick={handleResetForNewSet}
              className="mt-2"
            >
              Generate Practice Questions
            </Button>
          </div>
        )}

        {/* Question Cards */}
        {questions.map((q, index) => {
          const picked = selectedAnswers[q.id];
          const revealed = Boolean(revealedIds[q.id]);
          const isCorrect = picked && q.acceptedAnswers.includes(picked);

          return (
            <Card key={q.id} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-900">
                  {index + 1}
                </span>

                <div className="flex-1 space-y-3 min-w-0">
                  {/* Category & Mistake Pill Header */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-800">
                      {q.skillAreaName}
                    </span>

                    {q.mistakeId && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 border border-amber-200 flex items-center gap-1">
                        <Flame size={11} className="text-amber-600" />
                        Mistake Review: {q.grammarRuleTag || "Grammar"}
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-bold text-ink break-words">
                    {q.prompt}
                  </p>

                  <div className="space-y-2">
                    {q.options.map((opt) => {
                      const active = picked === opt.id;
                      const isRightOption = q.acceptedAnswers.includes(opt.id);

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectOption(q.id, opt.id)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-xs transition-all cursor-pointer",
                            !revealed &&
                              (active
                                ? "border-brand-600 bg-brand-50 font-bold text-brand-950"
                                : "border-line bg-white text-ink hover:border-brand-600"),
                            revealed &&
                              isRightOption &&
                              "border-emerald-500 bg-emerald-50 font-bold text-emerald-950",
                            revealed &&
                              active &&
                              !isRightOption &&
                              "border-rose-400 bg-rose-50 font-bold text-rose-900",
                          )}
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-muted font-extrabold text-[11px]">
                            {opt.id}
                          </span>
                          <span className="flex-1 break-words">
                            {opt.content}
                          </span>
                          {revealed && isRightOption && (
                            <CheckCircle2
                              size={16}
                              className="shrink-0 text-emerald-600"
                            />
                          )}
                          {revealed && active && !isRightOption && (
                            <XCircle
                              size={16}
                              className="shrink-0 text-rose-600"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {!revealed ? (
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!picked}
                        onClick={() => handleCheckAnswer(q.id)}
                      >
                        Check Answer
                      </Button>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "rounded-xl border p-3.5 text-xs space-y-1",
                        isCorrect
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                          : "border-amber-200 bg-amber-50/80 text-amber-950",
                      )}
                    >
                      <div className="flex items-center gap-1.5 font-extrabold">
                        <Sparkles size={14} />
                        <span>
                          {isCorrect
                            ? "Spot on! Great job."
                            : `Correct answer: ${q.acceptedAnswers.join(", ")}`}
                        </span>
                      </div>
                      <p className="leading-relaxed">{q.explanation}</p>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
