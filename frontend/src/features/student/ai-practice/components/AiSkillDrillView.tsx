import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Flame,
  Layers,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { statedLevel } from "../utils/studentLevel";
import { formatMistakeTag } from "../utils/formatMistake";
import type { SkillArea } from "@/features/lookups/types";
import type {
  AiWorkoutQuestion,
  SkillFocus,
  StudentAiContextSummary,
} from "../types";
import {
  DolphinLoader,
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";

interface AiSkillDrillViewProps {
  context: StudentAiContextSummary | null;
  skillAreas: SkillArea[];
  isLoadingSkills?: boolean;
  initialFocus?: SkillFocus | null;
  onBackToHub?: () => void;
}

export function AiSkillDrillView({
  context,
  skillAreas,
  isLoadingSkills = false,
  initialFocus = null,
  onBackToHub,
}: AiSkillDrillViewProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [userSelectedSkillId, setUserSelectedSkillId] = useState<number | null>(
    null,
  );
  const [questions, setQuestions] = useState<AiWorkoutQuestion[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<string, string>
  >({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [hasSubmittedThisSet, setHasSubmittedThisSet] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isReviewing, setIsReviewing] = useState(false);
  const hasFetchedInitial = useRef(false);

  const visibleSkillAreas = useMemo(() => {
    if (!initialFocus) return skillAreas;

    const pattern =
      initialFocus === "grammar-vocabulary" ? /grammar|vocab/i : /listen|read/i;
    const matches = skillAreas.filter((skill) => pattern.test(skill.name));

    return matches.length > 0 ? matches : skillAreas;
  }, [initialFocus, skillAreas]);

  // Default initial skill to student's weakest skill (if available in list)
  const fallbackSkillId =
    visibleSkillAreas.find((s) => s.id === context?.weakestSkill?.id)?.id ??
    visibleSkillAreas[0]?.id ??
    null;

  const selectedSkillId =
    userSelectedSkillId !== null &&
    visibleSkillAreas.some((skill) => skill.id === userSelectedSkillId)
      ? userSelectedSkillId
      : fallbackSkillId;

  const activeSkill = visibleSkillAreas.find((s) => s.id === selectedSkillId);

  const fetchQuestionsForSkill = async (skillId: number) => {
    setIsGenerating(true);
    setSelectedAnswers({});
    setRevealedIds({});
    setHasSubmittedThisSet(false);
    setIsReviewing(false);
    setCurrentIdx(0);
    try {
      const result = await aiPracticeApi.generateSkillWorkout(skillId);
      setQuestions(result);
    } catch (err) {
      toast.error(
        getApiErrorMessage(
          err,
          "Could not generate practice questions for this skill. Please try again.",
        ),
      );
    } finally {
      setIsGenerating(false);
    }
  };

  // Auto-fetch questions on mount once skills are available
  useEffect(() => {
    if (
      selectedSkillId !== null &&
      questions.length === 0 &&
      !isGenerating &&
      !hasFetchedInitial.current
    ) {
      hasFetchedInitial.current = true;
      fetchQuestionsForSkill(selectedSkillId);
    }
  }, [selectedSkillId, questions.length, isGenerating]);

  const handleSelectSkill = (skillId: number) => {
    if (skillId === selectedSkillId && questions.length > 0) return;
    setUserSelectedSkillId(skillId);
    fetchQuestionsForSkill(skillId);
  };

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
      const mistakeItems = questions
        .filter((q) => Boolean(q.mistakeId))
        .map((q) => ({
          mistakeId: q.mistakeId!,
          isCorrect: Boolean(
            selectedAnswers[q.id] &&
              q.acceptedAnswers.includes(selectedAnswers[q.id]),
          ),
        }));

      if (mistakeItems.length > 0) {
        try {
          await aiPracticeApi.submitWorkoutResults(mistakeItems);
          queryClient.invalidateQueries({
            queryKey: ["ai-practice", "context"],
          });
        } catch {
          // ignore background sync error
        }
      }
    }
  };

  const correctCount = useMemo(() => {
    return questions.filter(
      (q) =>
        revealedIds[q.id] &&
        selectedAnswers[q.id] &&
        q.acceptedAnswers.includes(selectedAnswers[q.id]),
    ).length;
  }, [questions, revealedIds, selectedAnswers]);

  const answeredCount = Object.keys(revealedIds).length;
  const allCompleted =
    questions.length > 0 && questions.every((q) => revealedIds[q.id]);

  const activeIndex = Math.min(
    Math.max(0, currentIdx),
    Math.max(0, questions.length - 1),
  );
  const activeQuestion = questions[activeIndex];
  const showCompletionScreen = allCompleted && !isReviewing;

  // Dynamic Phin Companion state
  const isCurrentRevealed = activeQuestion
    ? Boolean(revealedIds[activeQuestion.id])
    : false;
  const isCurrentCorrect =
    activeQuestion &&
    isCurrentRevealed &&
    selectedAnswers[activeQuestion.id] &&
    activeQuestion.acceptedAnswers.includes(selectedAnswers[activeQuestion.id]);

  let phinMood: PhinMood = "happy";
  let phinMessage = t("studentHome:practice.companionDefault");

  if (showCompletionScreen) {
    phinMood = "excited";
    phinMessage = t("studentHome:practice.companionFinished");
  } else if (isCurrentRevealed) {
    if (isCurrentCorrect) {
      phinMood = "excited";
      phinMessage = t("studentHome:practice.companionCorrect");
    } else {
      phinMood = "worried";
      phinMessage = t("studentHome:practice.companionWrong");
    }
  }

  return (
    <div className="w-full px-[clamp(16px,2.5vw,48px)] py-6 sm:py-8 bg-canvas">
      <div className="mx-auto w-full max-w-[1480px] space-y-6">
        {/* Top Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
          {/* Left: Skill Title & Level */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-900 shrink-0 shadow-2xs">
              <Layers size={14} className="text-indigo-600" aria-hidden />
              <span>
                {activeSkill?.name || t("studentHome:practice.drillTitle")}
              </span>
            </span>

            {statedLevel(context) && (
              <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700 shadow-2xs">
                {statedLevel(context)}
              </span>
            )}
          </div>

          {/* Center: Skill Filter Pills */}
          <div className="inline-flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1 rounded-xl bg-slate-100 border border-slate-200/80 shadow-2xs">
            {isLoadingSkills ? (
              <span className="text-xs text-slate-500 px-3 py-1">
                {t("studentHome:practice.loadingSkills")}
              </span>
            ) : (
              visibleSkillAreas.map((skill) => {
                const isSelected = skill.id === selectedSkillId;
                const isWeakest = skill.id === context?.weakestSkill?.id;

                return (
                  <button
                    key={skill.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleSelectSkill(skill.id)}
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                      isSelected
                        ? "bg-white text-indigo-950 shadow-xs font-extrabold ring-1 ring-slate-900/5"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
                    )}
                  >
                    <span>{skill.name}</span>
                    {isWeakest && (
                      <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                        {t("studentHome:practice.tagWeakness")}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Right: Refresh Set */}
          {selectedSkillId !== null && (
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              disabled={isGenerating}
              onClick={() => fetchQuestionsForSkill(selectedSkillId)}
              className="text-xs font-bold text-slate-700 hover:text-slate-900 cursor-pointer rounded-xl bg-white shadow-2xs shrink-0"
            >
              {isGenerating
                ? t("studentHome:practice.generating")
                : t("studentHome:practice.newSet")}
            </Button>
          )}
        </div>

        {/* Loading State */}
        {isGenerating && questions.length === 0 && (
          <div className="rounded-[24px] border border-[var(--blue-100)] bg-white p-12 text-center shadow-2xs">
            <DolphinLoader
              compact
              label={t("studentHome:practice.loadingDrill", {
                skill: activeSkill?.name || "",
              })}
            />
          </div>
        )}

        {/* Empty State */}
        {!isGenerating && questions.length === 0 && (
          <div className="rounded-[24px] border border-[var(--blue-100)] bg-white p-12 text-center space-y-4 shadow-2xs max-w-xl mx-auto">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-indigo-50 text-indigo-800 border border-indigo-100 mx-auto">
              <Layers size={28} aria-hidden />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-lg font-extrabold text-slate-900">
                {t("studentHome:practice.readyDrill", {
                  skill: activeSkill?.name || "",
                })}
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                {t("studentHome:practice.readyDrillSub")}
              </p>
            </div>
            {selectedSkillId !== null && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => fetchQuestionsForSkill(selectedSkillId)}
                className="rounded-xl px-6 font-bold cursor-pointer shadow-xs"
              >
                {t("studentHome:practice.generateQuestions")}
              </Button>
            )}
          </div>
        )}

        {/* Completion Celebration Screen */}
        {showCompletionScreen && (
          <div className="rounded-[24px] border border-emerald-200 bg-gradient-to-b from-emerald-50/60 via-white to-white p-8 sm:p-10 shadow-sm text-center space-y-6 max-w-2xl mx-auto">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25">
              <Trophy size={32} aria-hidden />
            </div>
            <div className="space-y-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                {t("studentHome:practice.setCompleted")}
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {t("studentHome:practice.scoreSummary", {
                  correct: correctCount,
                  total: questions.length,
                  percent: Math.round((correctCount / questions.length) * 100),
                })}
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                {correctCount === questions.length
                  ? t("studentHome:practice.scoreFlawless")
                  : t("studentHome:practice.scoreEncourage")}
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {selectedSkillId !== null && (
                <Button
                  variant="primary"
                  icon={RefreshCw}
                  onClick={() => fetchQuestionsForSkill(selectedSkillId)}
                  className="rounded-xl px-5 font-bold cursor-pointer shadow-xs"
                >
                  {t("studentHome:practice.practiceMore")}
                </Button>
              )}
              <Button
                variant="outline"
                icon={Eye}
                onClick={() => setIsReviewing(true)}
                className="rounded-xl px-5 font-bold cursor-pointer bg-white"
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
        )}

        {/* 12-Column Studio Bento Grid: Practice Stage (8 cols) + AI Companion (4 cols) */}
        {questions.length > 0 &&
          (!allCompleted || isReviewing) &&
          activeQuestion && (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left Column (8 cols): Main Interactive Stage */}
              <section className="lg:col-span-8 rounded-[24px] border border-[var(--blue-100)] bg-white p-5 sm:p-7 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_12px_28px_rgb(8,46,79,0.06)] space-y-6">
                {/* Progress & Meta Header */}
                <div className="space-y-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <div className="flex items-center gap-2">
                      <span className="text-brand-900 text-sm font-extrabold">
                        {t("studentHome:practice.questionNumber", {
                          current: activeIndex + 1,
                          total: questions.length,
                        })}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-slate-500 font-semibold">
                        {activeQuestion.skillAreaName}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 bg-slate-50 px-3 py-1 rounded-full border border-slate-200/60 shadow-2xs">
                      {t("studentHome:practice.questionsAnswered", {
                        count: answeredCount,
                        total: questions.length,
                      })}{" "}
                      ·{" "}
                      {t("studentHome:practice.correctCount", {
                        count: correctCount,
                      })}
                    </span>
                  </div>

                  {/* 5-Segment Pill Bar */}
                  <div className="grid grid-cols-5 gap-2 h-2">
                    {questions.map((q, idx) => {
                      const isRev = Boolean(revealedIds[q.id]);
                      const isCor =
                        isRev &&
                        selectedAnswers[q.id] &&
                        q.acceptedAnswers.includes(selectedAnswers[q.id]);
                      const isAct = idx === activeIndex;

                      let bar = "bg-slate-100 hover:bg-slate-200";
                      if (isRev)
                        bar = isCor
                          ? "bg-emerald-500 shadow-2xs"
                          : "bg-rose-400 shadow-2xs";
                      else if (isAct) bar = "bg-brand-600 shadow-2xs";
                      else if (selectedAnswers[q.id]) bar = "bg-brand-200";

                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setCurrentIdx(idx)}
                          className={cn(
                            "h-full rounded-full transition-all cursor-pointer focus:outline-none",
                            bar,
                            isAct && "ring-2 ring-brand-400 ring-offset-2",
                          )}
                          title={`Question ${idx + 1}`}
                        />
                      );
                    })}
                  </div>

                  {/* Mistake Tag */}
                  {activeQuestion.grammarRuleTag && (
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 border border-amber-200">
                        <Flame
                          size={13}
                          className="text-amber-600"
                          aria-hidden
                        />
                        <span>
                          {t("studentHome:practice.mistakeReview", {
                            rule: formatMistakeTag(
                              activeQuestion.grammarRuleTag,
                            ),
                          })}
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Prompt */}
                <div className="space-y-1.5">
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug tracking-tight">
                    {activeQuestion.prompt}
                  </h3>
                </div>

                {/* Interactive Option Cards */}
                <div
                  className="space-y-3"
                  role="radiogroup"
                  aria-label={activeQuestion.prompt}
                >
                  {activeQuestion.options.map((opt) => {
                    const picked = selectedAnswers[activeQuestion.id];
                    const isRev = Boolean(revealedIds[activeQuestion.id]);
                    const isSel = picked === opt.id;
                    const isRight = activeQuestion.acceptedAnswers.includes(
                      opt.id,
                    );

                    let cardStyle =
                      "border-slate-200/90 bg-white text-slate-800 hover:border-brand-400 hover:bg-brand-50/20";
                    let badgeStyle =
                      "border-slate-200 bg-slate-100 text-slate-700";

                    if (isRev) {
                      if (isRight) {
                        cardStyle =
                          "border-emerald-500 bg-emerald-50/70 text-emerald-950 font-bold shadow-2xs ring-1 ring-emerald-500/20";
                        badgeStyle =
                          "border-emerald-500 bg-emerald-600 text-white";
                      } else if (isSel) {
                        cardStyle =
                          "border-rose-400 bg-rose-50/70 text-rose-950 shadow-2xs ring-1 ring-rose-400/20";
                        badgeStyle = "border-rose-400 bg-rose-500 text-white";
                      } else {
                        cardStyle =
                          "border-slate-200/60 bg-slate-50/50 text-slate-400 opacity-60";
                        badgeStyle =
                          "border-slate-200 bg-slate-100 text-slate-400";
                      }
                    } else if (isSel) {
                      cardStyle =
                        "border-brand-600 bg-brand-50/40 text-brand-950 font-semibold shadow-xs ring-2 ring-brand-500/20";
                      badgeStyle = "border-brand-600 bg-brand-700 text-white";
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isRev}
                        onClick={() =>
                          handleSelectOption(activeQuestion.id, opt.id)
                        }
                        className={cn(
                          "group relative flex w-full items-center justify-between rounded-2xl border p-4 sm:p-4.5 text-left transition-all duration-200 cursor-pointer",
                          cardStyle,
                        )}
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <span
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-xl border text-sm font-extrabold transition-all",
                              badgeStyle,
                            )}
                          >
                            {opt.id}
                          </span>
                          <span className="text-sm sm:text-base leading-snug break-words font-medium">
                            {opt.content}
                          </span>
                        </div>
                        <div className="shrink-0 pl-3">
                          {isRev && isRight && (
                            <CheckCircle2
                              size={22}
                              className="text-emerald-600"
                              aria-hidden
                            />
                          )}
                          {isRev && isSel && !isRight && (
                            <XCircle
                              size={22}
                              className="text-rose-500"
                              aria-hidden
                            />
                          )}
                          {!isRev && isSel && (
                            <div className="size-5 rounded-full border-2 border-brand-600 bg-brand-600 flex items-center justify-center text-white">
                              <Check size={12} strokeWidth={3} aria-hidden />
                            </div>
                          )}
                          {!isRev && !isSel && (
                            <div className="size-5 rounded-full border-2 border-slate-300 group-hover:border-brand-400 transition-colors" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Answer Explanation Box */}
                {revealedIds[activeQuestion.id] && (
                  <div
                    className={cn(
                      "rounded-2xl border p-4 sm:p-5 text-sm transition-all animate-in fade-in-50 duration-200 space-y-2",
                      isCurrentCorrect
                        ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
                        : "border-rose-200 bg-rose-50/80 text-rose-950",
                    )}
                  >
                    <div className="flex items-center gap-2 font-extrabold">
                      {isCurrentCorrect ? (
                        <>
                          <CheckCircle2
                            size={18}
                            className="text-emerald-600 shrink-0"
                            aria-hidden
                          />
                          <span>{t("studentHome:practice.spotOn")}</span>
                        </>
                      ) : (
                        <>
                          <XCircle
                            size={18}
                            className="text-rose-600 shrink-0"
                            aria-hidden
                          />
                          <span>
                            {t("studentHome:practice.correctAnswer", {
                              answer: activeQuestion.acceptedAnswers.join(", "),
                            })}
                          </span>
                        </>
                      )}
                    </div>
                    {activeQuestion.explanation && (
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-700 pl-6 border-l-2 border-current/30">
                        {activeQuestion.explanation}
                      </p>
                    )}
                  </div>
                )}

                {/* Action Navigation Row */}
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={ArrowLeft}
                    disabled={activeIndex === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="text-xs sm:text-sm font-bold text-slate-600 hover:text-slate-900 cursor-pointer rounded-xl"
                  >
                    {t("studentHome:practice.previousQuestion")}
                  </Button>

                  <div>
                    {!revealedIds[activeQuestion.id] ? (
                      <Button
                        variant="primary"
                        disabled={!selectedAnswers[activeQuestion.id]}
                        onClick={() => handleCheckAnswer(activeQuestion.id)}
                        className="rounded-xl px-6 font-bold cursor-pointer shadow-xs"
                      >
                        {t("studentHome:practice.checkAnswer")}
                      </Button>
                    ) : activeIndex < questions.length - 1 ? (
                      <Button
                        variant="primary"
                        icon={ArrowRight}
                        onClick={() => setCurrentIdx((i) => i + 1)}
                        className="rounded-xl px-6 font-bold cursor-pointer shadow-xs"
                      >
                        {t("studentHome:practice.nextQuestion")}
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        onClick={() => setIsReviewing(false)}
                        className="rounded-xl px-6 font-bold cursor-pointer bg-emerald-600 hover:bg-emerald-700 shadow-xs"
                      >
                        {t("studentHome:practice.finishSet")}
                      </Button>
                    )}
                  </div>
                </div>
              </section>

              {/* Right Column (4 cols): AI Companion & Mastery Rail */}
              <aside className="lg:col-span-4 space-y-5">
                {/* 1. Phin Companion Card */}
                <div className="rounded-[24px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_12px_28px_rgb(8,46,79,0.06)] space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-900 uppercase tracking-wider">
                      <Sparkles
                        size={11}
                        className="text-amber-500"
                        aria-hidden
                      />
                      <span>{t("studentHome:practice.companionTitle")}</span>
                    </span>
                    {context?.streakDays ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        <Flame
                          size={12}
                          className="text-amber-600"
                          aria-hidden
                        />
                        <span>{context.streakDays}d</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-center text-center py-2">
                    <DolphinMascot size={84} mood={phinMood} swim pop />
                    <div className="mt-3 relative rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs sm:text-sm text-slate-700 leading-relaxed shadow-2xs">
                      <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 size-3 rotate-45 bg-slate-50 border-t border-l border-slate-200/80" />
                      <p className="relative z-10 font-medium">{phinMessage}</p>
                    </div>
                  </div>
                </div>

                {/* 2. Session Progress & Metrics */}
                <div className="rounded-[24px] border border-[var(--blue-100)] bg-white p-5 shadow-2xs space-y-3.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {t("studentHome:practice.sessionProgress")}
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                      <span className="text-[11px] text-slate-500 block">
                        {t("studentHome:practice.sessionScore")}
                      </span>
                      <span className="text-base font-extrabold text-slate-900">
                        {correctCount} / {questions.length}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                      <span className="text-[11px] text-slate-500 block">
                        {t("studentHome:practice.sessionAccuracy")}
                      </span>
                      <span className="text-base font-extrabold text-emerald-600">
                        {answeredCount > 0
                          ? `${Math.round((correctCount / answeredCount) * 100)}%`
                          : "0%"}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3 text-xs text-emerald-900 flex items-center gap-2">
                    <Trophy
                      size={16}
                      className="text-emerald-600 shrink-0"
                      aria-hidden
                    />
                    <span>{t("studentHome:practice.sessionRewardDesc")}</span>
                  </div>
                </div>

                {/* 3. Quick Learning Tip */}
                <div className="rounded-[24px] border border-sky-100 bg-gradient-to-br from-white via-sky-50/30 to-indigo-50/20 p-5 shadow-2xs space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-900">
                    <Lightbulb
                      size={14}
                      className="text-amber-500"
                      aria-hidden
                    />
                    <span>{t("studentHome:practice.coachTipTitle")}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {t("studentHome:practice.drillTip")}
                  </p>
                </div>
              </aside>
            </div>
          )}
      </div>
    </div>
  );
}
