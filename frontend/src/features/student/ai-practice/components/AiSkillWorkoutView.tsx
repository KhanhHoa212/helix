import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { statedLevel } from "../utils/studentLevel";
import { formatMistakeTag } from "../utils/formatMistake";
import type {
  AiWorkoutQuestion,
  StudentAiContextSummary,
  WorkoutAnswerResultItem,
  WorkoutMasteryUpdateSummary,
  WorkoutMode,
} from "../types";
import {
  DolphinLoader,
  DolphinMascot,
} from "@/components/common/DolphinMascot";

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
  onBackToHub?: () => void;
}

const WORKOUT_MODES = [
  {
    id: "adaptive_mix" as const,
    icon: Sparkles,
  },
  {
    id: "direct_errors" as const,
    icon: Target,
  },
  {
    id: "similar_patterns" as const,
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
  onBackToHub,
}: AiSkillWorkoutViewProps) {
  const { t } = useTranslation();
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<string, string>
  >({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [hasSubmittedThisSet, setHasSubmittedThisSet] = useState(false);
  const [submissionSummary, setSubmissionSummary] =
    useState<WorkoutMasteryUpdateSummary | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);

  // Clamp current question index if questions change
  const activeIndex = Math.min(
    Math.max(0, currentIdx),
    Math.max(0, questions.length - 1),
  );
  const activeQuestion = questions[activeIndex];

  const handleSelectOption = (questionId: string, optionId: string) => {
    if (revealedIds[questionId]) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  const handleCheckAnswer = async (questionId: string) => {
    if (!selectedAnswers[questionId]) return;

    const nextRevealed = { ...revealedIds, [questionId]: true };
    setRevealedIds(nextRevealed);

    const allChecked =
      questions.length > 0 &&
      questions.every((q) => q.id === questionId || nextRevealed[q.id]);

    if (allChecked && !hasSubmittedThisSet) {
      setHasSubmittedThisSet(true);

      const mistakeItems: WorkoutAnswerResultItem[] = questions
        .filter((q) => Boolean(q.mistakeId))
        .map((q) => {
          const picked = selectedAnswers[q.id];
          const isCorrect = Boolean(
            picked && q.acceptedAnswers.includes(picked),
          );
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
    setIsReviewing(false);
    setCurrentIdx(0);
    onRegenerate();
  };

  const correctCount = useMemo(() => {
    return questions.filter(
      (q) =>
        revealedIds[q.id] &&
        selectedAnswers[q.id] &&
        q.acceptedAnswers.includes(selectedAnswers[q.id]),
    ).length;
  }, [questions, revealedIds, selectedAnswers]);

  const allCompleted =
    questions.length > 0 && questions.every((q) => revealedIds[q.id]);

  const showCompletionScreen = allCompleted && !isReviewing;

  return (
    <div className="h-full flex flex-col justify-between overflow-y-auto lg:overflow-hidden bg-canvas p-3 sm:p-5">
      {/* Sleek Top Control Strip */}
      <div className="w-full max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 shrink-0 pb-3 border-b border-[var(--blue-100)]">
        {/* Left: Focus Skill & Level */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-900 shrink-0">
            <Target size={13} className="text-sky-600" />
            <span>
              {context?.weakestSkill?.name ||
                t("studentHome:practice.strengtheningDefault")}
            </span>
          </span>

          {statedLevel(context) && (
            <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {statedLevel(context)}
            </span>
          )}

          {fromSessionId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
              <Flame size={12} className="text-amber-600" />
              <span>#{fromSessionId}</span>
              {onClearSessionFilter && (
                <button
                  type="button"
                  onClick={onClearSessionFilter}
                  className="hover:text-amber-950 ml-0.5 cursor-pointer"
                  title={t("studentHome:practice.clearFilter")}
                >
                  <X size={11} />
                </button>
              )}
            </span>
          )}
        </div>

        {/* Center: Segmented Mode Selector */}
        <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200/70 shadow-2xs">
          {WORKOUT_MODES.map((m) => {
            const active = currentMode === m.id;
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                disabled={isGenerating}
                onClick={() => {
                  if (currentMode !== m.id) {
                    onChangeMode(m.id);
                    setSelectedAnswers({});
                    setRevealedIds({});
                    setHasSubmittedThisSet(false);
                    setSubmissionSummary(null);
                    setIsReviewing(false);
                    setCurrentIdx(0);
                  }
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1 text-xs font-bold transition-all cursor-pointer",
                  active
                    ? "bg-white text-brand-950 shadow-2xs font-extrabold ring-1 ring-black/5"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
                )}
              >
                <Icon
                  size={13}
                  className={active ? "text-brand-600" : "text-slate-500"}
                />
                <span>
                  {m.id === "adaptive_mix"
                    ? t("studentHome:practice.adaptiveMix")
                    : m.id === "direct_errors"
                      ? t("studentHome:practice.directMistakes")
                      : t("studentHome:practice.similarPatterns")}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Refresh Set */}
        <Button
          variant="ghost"
          size="sm"
          icon={RefreshCw}
          disabled={isGenerating}
          onClick={handleResetForNewSet}
          className="text-xs font-bold text-slate-700 hover:text-slate-900 cursor-pointer rounded-xl"
        >
          {isGenerating
            ? t("studentHome:practice.generating")
            : t("studentHome:practice.newSet")}
        </Button>
      </div>

      {/* Main Interactive Stage */}
      {isGenerating && questions.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center p-6">
          <DolphinLoader
            compact
            label={t("studentHome:practice.loadingWorkout")}
          />
        </div>
      )}

      {!isGenerating && questions.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-sky-50 text-sky-800 border border-sky-100 mx-auto">
            <Sparkles size={28} />
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-extrabold text-slate-900">
              {t("studentHome:practice.readyWorkout")}
            </h4>
            <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
              {t("studentHome:practice.readyWorkoutSub")}
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={onRegenerate}
            className="rounded-xl px-5 font-bold cursor-pointer"
          >
            {t("studentHome:practice.generateQuestions")}
          </Button>
        </div>
      )}

      {showCompletionScreen && (
        <div className="flex-1 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50/60 via-white to-white p-6 sm:p-8 shadow-sm text-center space-y-4">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25">
              <Trophy size={28} />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                {t("studentHome:practice.workoutCompleted")}
              </span>
              <h2 className="text-2xl font-extrabold text-slate-900">
                {t("studentHome:practice.scoreSummary", {
                  correct: correctCount,
                  total: questions.length,
                  percent: Math.round((correctCount / questions.length) * 100),
                })}
              </h2>
              <p className="text-xs text-slate-600">
                {correctCount === questions.length
                  ? t("studentHome:practice.scoreFlawless")
                  : t("studentHome:practice.scoreEncourage")}
              </p>
            </div>

            {submissionSummary?.newlyMasteredTags &&
              submissionSummary.newlyMasteredTags.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-left space-y-1.5">
                  <span className="text-xs font-bold text-emerald-950">
                    {t("studentHome:practice.mastered")}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {submissionSummary.newlyMasteredTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-emerald-200/90 px-2.5 py-0.5 text-xs font-extrabold text-emerald-950"
                      >
                        ✓ {formatMistakeTag(tag)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <Button
                variant="primary"
                icon={RefreshCw}
                onClick={handleResetForNewSet}
                className="rounded-xl font-bold cursor-pointer shadow-sm"
              >
                {t("studentHome:practice.practiceMore")}
              </Button>
              <Button
                variant="secondary"
                icon={Eye}
                onClick={() => setIsReviewing(true)}
                className="rounded-xl font-bold cursor-pointer"
              >
                {t("studentHome:practice.reviewQuestions")}
              </Button>
              {onBackToHub && (
                <Button
                  variant="ghost"
                  onClick={onBackToHub}
                  className="rounded-xl font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {t("studentHome:practice.learningHub")}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Zero-Scroll Question Canvas */}
      {questions.length > 0 &&
        (!allCompleted || isReviewing) &&
        activeQuestion && (
          <div className="w-full max-w-3xl mx-auto flex-1 flex flex-col justify-center py-2 sm:py-3">
            <div className="bg-white rounded-2xl border border-[var(--blue-100)] shadow-sm p-4 sm:p-6 flex flex-col justify-between gap-4">
              {/* Question Progress & Meta */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span className="text-brand-900 font-extrabold">
                    {t("studentHome:practice.questionNumber", {
                      current: activeIndex + 1,
                      total: questions.length,
                    })}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {t("studentHome:practice.questionsAnswered", {
                      count: Object.keys(revealedIds).length,
                      total: questions.length,
                    })}{" "}
                    ·{" "}
                    {t("studentHome:practice.correctCount", {
                      count: correctCount,
                    })}
                  </span>
                </div>

                {/* 5-Segment Bar */}
                <div className="grid grid-cols-5 gap-1.5 h-1.5">
                  {questions.map((q, idx) => {
                    const isRev = Boolean(revealedIds[q.id]);
                    const isCor =
                      isRev &&
                      selectedAnswers[q.id] &&
                      q.acceptedAnswers.includes(selectedAnswers[q.id]);
                    const isAct = idx === activeIndex;

                    let bar = "bg-slate-200";
                    if (isRev) bar = isCor ? "bg-emerald-500" : "bg-rose-400";
                    else if (isAct) bar = "bg-brand-600";
                    else if (selectedAnswers[q.id]) bar = "bg-brand-200";

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        className={cn(
                          "h-full rounded-full transition-all cursor-pointer focus:outline-none",
                          bar,
                          isAct && "ring-2 ring-brand-400 ring-offset-1",
                        )}
                        title={`Question ${idx + 1}`}
                      />
                    );
                  })}
                </div>

                {/* Humanized Tag Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-extrabold text-brand-900 border border-brand-100">
                    {activeQuestion.skillAreaName}
                  </span>

                  {activeQuestion.grammarRuleTag && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-extrabold text-amber-900 border border-amber-200 flex items-center gap-1">
                      <Flame size={12} className="text-amber-600" />
                      <span>
                        {t("studentHome:practice.mistakeReview", {
                          rule: formatMistakeTag(activeQuestion.grammarRuleTag),
                        })}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* Prompt */}
              <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                {activeQuestion.prompt}
              </h3>

              {/* Options */}
              <div className="space-y-2">
                {activeQuestion.options.map((opt) => {
                  const picked = selectedAnswers[activeQuestion.id];
                  const isRev = Boolean(revealedIds[activeQuestion.id]);
                  const isSel = picked === opt.id;
                  const isRight = activeQuestion.acceptedAnswers.includes(
                    opt.id,
                  );

                  let style =
                    "border-line bg-white text-slate-800 hover:border-brand-300 hover:bg-slate-50/50";
                  let badgeStyle = "border-line bg-slate-100 text-slate-700";

                  if (!isRev && isSel) {
                    style =
                      "border-brand-600 bg-brand-50 text-brand-950 font-bold ring-2 ring-brand-500/20";
                    badgeStyle =
                      "border-brand-500 bg-brand-600 text-white font-extrabold";
                  } else if (isRev) {
                    if (isRight) {
                      style =
                        "border-emerald-500 bg-emerald-50 font-bold text-emerald-950 ring-1 ring-emerald-500/20";
                      badgeStyle =
                        "border-emerald-500 bg-emerald-600 text-white font-extrabold";
                    } else if (isSel && !isRight) {
                      style =
                        "border-rose-400 bg-rose-50 font-bold text-rose-950 ring-1 ring-rose-400/20";
                      badgeStyle =
                        "border-rose-400 bg-rose-600 text-white font-extrabold";
                    }
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        handleSelectOption(activeQuestion.id, opt.id)
                      }
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 sm:py-3 text-left text-xs sm:text-sm transition-all cursor-pointer",
                        style,
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition-colors",
                          badgeStyle,
                        )}
                      >
                        {opt.id}
                      </span>
                      <span className="flex-1 break-words">{opt.content}</span>
                      {isRev && isRight && (
                        <CheckCircle2
                          size={18}
                          className="shrink-0 text-emerald-600"
                        />
                      )}
                      {isRev && isSel && !isRight && (
                        <XCircle size={18} className="shrink-0 text-rose-600" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Explanation box */}
              {revealedIds[activeQuestion.id] && (
                <div
                  className={cn(
                    "rounded-xl border p-3 text-xs space-y-1 animate-in fade-in duration-150",
                    selectedAnswers[activeQuestion.id] &&
                      activeQuestion.acceptedAnswers.includes(
                        selectedAnswers[activeQuestion.id],
                      )
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      : "border-amber-200 bg-amber-50/80 text-amber-950",
                  )}
                >
                  <div className="flex items-center gap-1.5 font-extrabold text-xs">
                    <Sparkles size={14} />
                    <span>
                      {selectedAnswers[activeQuestion.id] &&
                      activeQuestion.acceptedAnswers.includes(
                        selectedAnswers[activeQuestion.id],
                      )
                        ? t("studentHome:practice.spotOn")
                        : t("studentHome:practice.correctAnswer", {
                            answer: activeQuestion.acceptedAnswers.join(", "),
                          })}
                    </span>
                  </div>
                  <p className="leading-relaxed opacity-95 text-[11px] sm:text-xs">
                    {activeQuestion.explanation}
                  </p>
                </div>
              )}

              {/* Action Bar */}
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={ArrowLeft}
                  disabled={activeIndex === 0}
                  onClick={() => setCurrentIdx((p) => Math.max(0, p - 1))}
                  className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer rounded-xl"
                >
                  {t("studentHome:practice.previousQuestion")}
                </Button>

                <div>
                  {!revealedIds[activeQuestion.id] ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!selectedAnswers[activeQuestion.id]}
                      onClick={() => handleCheckAnswer(activeQuestion.id)}
                      className="px-6 font-bold cursor-pointer shadow-sm rounded-xl"
                    >
                      {t("studentHome:practice.checkAnswer")}
                    </Button>
                  ) : activeIndex < questions.length - 1 ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        setCurrentIdx((p) =>
                          Math.min(questions.length - 1, p + 1),
                        )
                      }
                      className="px-6 font-bold cursor-pointer shadow-sm rounded-xl"
                    >
                      {t("studentHome:practice.nextQuestion")}{" "}
                      <ArrowRight size={14} className="ml-1 inline" />
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIsReviewing(false)}
                      className="px-6 font-bold cursor-pointer shadow-sm rounded-xl"
                    >
                      {t("studentHome:practice.finishSet")}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Micro Phin Footer hint (non-intrusive) */}
      <div className="w-full max-w-4xl mx-auto shrink-0 pt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500">
        <DolphinMascot size={20} />
        <span>{t("studentHome:practice.workoutTip")}</span>
      </div>
    </div>
  );
}
