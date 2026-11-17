import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Layers,
  RefreshCw,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { statedLevel } from "../utils/studentLevel";
import type { SkillArea } from "@/features/lookups/types";
import type {
  AiWorkoutQuestion,
  SkillFocus,
  StudentAiContextSummary,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiSkillDrillViewProps {
  context: StudentAiContextSummary | null;
  skillAreas: SkillArea[];
  isLoadingSkills?: boolean;
  initialFocus?: SkillFocus | null;
}

export function AiSkillDrillView({
  context,
  skillAreas,
  isLoadingSkills = false,
  initialFocus = null,
}: AiSkillDrillViewProps) {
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

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Header & Skill Selector */}
        <div className="rounded-xl border border-line bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div className="space-y-1">
              <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                <Layers size={14} /> SKILL-FOCUSED TRAINING
              </span>
              <h3 className="text-lg font-extrabold text-brand-950">
                Skill-Focused Training
              </h3>
              <p className="text-xs text-ink-muted">
                {statedLevel(context)
                  ? `Choose a skill you want to practice in depth. AI will automatically generate 5 questions tailored to your CEFR ${statedLevel(context)} level.`
                  : "Choose a skill you want to practice in depth. AI will automatically generate 5 questions for that skill."}
              </p>
            </div>

            {selectedSkillId !== null && (
              <Button
                variant="secondary"
                icon={RefreshCw}
                disabled={isGenerating}
                onClick={() => fetchQuestionsForSkill(selectedSkillId)}
              >
                {isGenerating ? "Generating..." : "Generate New Set"}
              </Button>
            )}
          </div>

          {/* Skill Selector Pills */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-ink">
              Select a skill to practice:
            </span>
            <div className="flex flex-wrap gap-2.5">
              {isLoadingSkills ? (
                <div className="flex items-center gap-2 py-2 text-xs text-ink-muted">
                  <DolphinSpinner size={14} />
                  <span>Loading skill areas...</span>
                </div>
              ) : (
                visibleSkillAreas.map((skill) => {
                  const isSelected = skill.id === selectedSkillId;
                  const isWeakest = skill.id === context?.weakestSkill?.id;
                  const isStrongest = skill.id === context?.strongestSkill?.id;

                  return (
                    <button
                      key={skill.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handleSelectSkill(skill.id)}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-all cursor-pointer",
                        isSelected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-950 shadow-sm ring-2 ring-indigo-600/20"
                          : "border-line bg-surface-muted text-ink-muted hover:border-indigo-300 hover:bg-white hover:text-ink",
                      )}
                    >
                      <span>{skill.name}</span>
                      {isWeakest && (
                        <span className="rounded-md bg-accent-100 px-1.5 py-0.5 text-[9px] font-extrabold text-accent-700">
                          Weakness
                        </span>
                      )}
                      {isStrongest && (
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-800">
                          Strength
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Loading card */}
        {isGenerating && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-line bg-white p-12 text-center shadow-sm">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-600/30">
              <DolphinSpinner size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                HELIX AI is generating 5 questions for {activeSkill?.name || ""}
                ...
              </h4>
              <p className="text-xs text-ink-muted">
                {statedLevel(context)
                  ? `Calibrating difficulty for level ${statedLevel(context)} (${context?.effectiveCourseLevel}).`
                  : "Adapting questions to the selected skill."}
              </p>
            </div>
          </div>
        )}

        {/* Empty state when haven't started generation */}
        {!isGenerating &&
          questions.length === 0 &&
          selectedSkillId !== null && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-line bg-white/70 p-12 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-700">
                <Sparkles size={24} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-brand-950">
                  Ready to practice {activeSkill?.name}?
                </h4>
                <p className="text-xs text-ink-muted">
                  Click below to generate a tailored multiple-choice workout for
                  this skill.
                </p>
              </div>
              <Button
                variant="primary"
                icon={RefreshCw}
                onClick={() => fetchQuestionsForSkill(selectedSkillId)}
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
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-extrabold text-indigo-900">
                  {index + 1}
                </span>
                <div className="flex-1 space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
                      {q.skillAreaName}
                    </span>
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
                                ? "border-indigo-600 bg-indigo-50 font-bold text-indigo-950"
                                : "border-line bg-white text-ink hover:border-indigo-300"),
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
                            ? "Correct! Well done."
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

        {/* Completion Card */}
        {allCompleted && (
          <div className="rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-6 shadow-sm space-y-4 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30">
              <Trophy size={28} />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                SET COMPLETED!
              </span>
              <h3 className="text-xl font-extrabold text-slate-900">
                You got {correctCount} / {questions.length} correct (
                {Math.round((correctCount / questions.length) * 100)}%)
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                {correctCount === questions.length
                  ? "Flawless score! Your mastery in this skill area has been reinforced."
                  : "Great effort! Review the explanations above to solidify your understanding."}
              </p>
            </div>
            {selectedSkillId !== null && (
              <div className="flex justify-center gap-3 pt-2">
                <Button
                  variant="primary"
                  icon={RefreshCw}
                  disabled={isGenerating}
                  onClick={() => fetchQuestionsForSkill(selectedSkillId)}
                >
                  {isGenerating ? "Generating..." : "Practice 5 More Questions"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
