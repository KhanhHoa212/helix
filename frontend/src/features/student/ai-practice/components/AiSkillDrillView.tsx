import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  Layers,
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

  const allCompleted =
    questions.length > 0 && questions.every((q) => revealedIds[q.id]);

  const activeIndex = Math.min(
    Math.max(0, currentIdx),
    Math.max(0, questions.length - 1),
  );
  const activeQuestion = questions[activeIndex];
  const showCompletionScreen = allCompleted && !isReviewing;

  return (
    <div className="h-full flex flex-col justify-between overflow-y-auto lg:overflow-hidden bg-canvas p-3 sm:p-5">
      {/* Sleek Top Control Strip */}
      <div className="w-full max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 shrink-0 pb-3 border-b border-[var(--blue-100)]">
        {/* Left: Skill Title & Level */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-900 shrink-0">
            <Layers size={13} className="text-indigo-600" />
            <span>
              {activeSkill?.name || t("studentHome:practice.drillTitle")}
            </span>
          </span>

          {statedLevel(context) && (
            <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {statedLevel(context)}
            </span>
          )}
        </div>

        {/* Center: Skill Filter Pills */}
        <div className="flex-1 min-w-0 max-w-xl mx-auto overflow-hidden">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-1 rounded-xl bg-slate-100 border border-slate-200/70 shadow-2xs">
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
                      "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1 text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                      isSelected
                        ? "bg-white text-indigo-950 shadow-2xs font-extrabold ring-1 ring-black/5"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
                    )}
                  >
                    <span>{skill.name}</span>
                    {isWeakest && (
                      <span className="rounded-md bg-accent-100 px-1 py-0.2 text-[9px] font-extrabold text-accent-700">
                        {t("studentHome:practice.tagWeakness")}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Refresh Set */}
        {selectedSkillId !== null && (
          <Button
            variant="ghost"
            size="sm"
            icon={RefreshCw}
            disabled={isGenerating}
            onClick={() => fetchQuestionsForSkill(selectedSkillId)}
            className="text-xs font-bold text-slate-700 hover:text-slate-900 cursor-pointer rounded-xl shrink-0"
          >
            {isGenerating
              ? t("studentHome:practice.generating")
              : t("studentHome:practice.newSet")}
          </Button>
        )}
      </div>

      {/* Main Interactive Stage */}
      {isGenerating && questions.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center p-6">
          <DolphinLoader
            compact
            label={t("studentHome:practice.loadingDrill", {
              skill: activeSkill?.name || "",
            })}
          />
        </div>
      )}

      {!isGenerating && questions.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-indigo-50 text-indigo-800 border border-indigo-100 mx-auto">
            <Layers size={28} />
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-extrabold text-slate-900">
              {t("studentHome:practice.readyDrill", {
                skill: activeSkill?.name || "",
              })}
            </h4>
            <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
              {t("studentHome:practice.readyDrillSub")}
            </p>
          </div>
          {selectedSkillId !== null && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => fetchQuestionsForSkill(selectedSkillId)}
              className="rounded-xl px-5 font-bold cursor-pointer"
            >
              {t("studentHome:practice.generateQuestions")}
            </Button>
          )}
        </div>
      )}

      {/* Completion View */}
      {showCompletionScreen && (
        <div className="flex-1 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50/60 via-white to-white p-6 sm:p-8 shadow-sm text-center space-y-4">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25">
              <Trophy size={28} />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                {t("studentHome:practice.setCompleted")}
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

            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              {selectedSkillId !== null && (
                <Button
                  variant="primary"
                  icon={RefreshCw}
                  onClick={() => fetchQuestionsForSkill(selectedSkillId)}
                  className="rounded-xl font-bold cursor-pointer shadow-sm"
                >
                  {t("studentHome:practice.practiceMore")}
                </Button>
              )}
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
                  <span className="text-indigo-900 font-extrabold">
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
                    else if (isAct) bar = "bg-indigo-600";
                    else if (selectedAnswers[q.id]) bar = "bg-indigo-200";

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        className={cn(
                          "h-full rounded-full transition-all cursor-pointer focus:outline-none",
                          bar,
                          isAct && "ring-2 ring-indigo-400 ring-offset-1",
                        )}
                        title={`Question ${idx + 1}`}
                      />
                    );
                  })}
                </div>

                {/* Humanized Tag Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-extrabold text-indigo-900 border border-indigo-100">
                    {activeQuestion.skillAreaName || activeSkill?.name}
                  </span>

                  {activeQuestion.grammarRuleTag && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-extrabold text-amber-900 border border-amber-200">
                      {formatMistakeTag(activeQuestion.grammarRuleTag)}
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
                    "border-line bg-white text-slate-800 hover:border-indigo-300 hover:bg-slate-50/50";
                  let badgeStyle = "border-line bg-slate-100 text-slate-700";

                  if (!isRev && isSel) {
                    style =
                      "border-indigo-600 bg-indigo-50 text-indigo-950 font-bold ring-2 ring-indigo-500/20";
                    badgeStyle =
                      "border-indigo-500 bg-indigo-600 text-white font-extrabold";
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
        <span>{t("studentHome:practice.drillTip")}</span>
      </div>
    </div>
  );
}
