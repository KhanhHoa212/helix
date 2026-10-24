import { useState } from "react";
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import { Button, Card } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import type { AiWorkoutQuestion, StudentAiContextSummary } from "../types";

interface AiSkillWorkoutViewProps {
  context: StudentAiContextSummary | null;
  questions: AiWorkoutQuestion[];
  isGenerating: boolean;
  onRegenerate: () => void;
}

export function AiSkillWorkoutView({
  context,
  questions,
  isGenerating,
  onRegenerate,
}: AiSkillWorkoutViewProps) {
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<string, string>
  >({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const handleSelectOption = (questionId: string, optionId: string) => {
    if (revealedIds[questionId]) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  const handleCheckAnswer = (questionId: string) => {
    if (!selectedAnswers[questionId]) return;
    setRevealedIds((prev) => ({ ...prev, [questionId]: true }));
  };

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Header Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-5 shadow-sm">
          <div className="space-y-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-700 flex items-center gap-1.5">
              <Target size={13} /> TARGETED SKILL WORKOUT
            </span>
            <h3 className="text-lg font-extrabold text-brand-950">
              Strengthening: {context?.weakestSkill?.name || "your skills"}
              {context ? ` (${context.effectiveCefrLevel})` : ""}
            </h3>
            <p className="text-xs text-ink-muted">
              {context
                ? "Questions are tailored to your placement breakdown and recent assignment mistakes."
                : "Five questions to practice your current skills."}
            </p>
          </div>

          <Button
            variant="secondary"
            icon={RefreshCw}
            disabled={isGenerating}
            onClick={() => {
              setSelectedAnswers({});
              setRevealedIds({});
              onRegenerate();
            }}
          >
            {isGenerating ? "Generating..." : "New 5-Question Set"}
          </Button>
        </div>

        {isGenerating && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-line bg-white p-12 text-center shadow-sm">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-900 text-white">
              <Loader2 size={24} className="animate-spin" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                AI is crafting your tailored practice questions...
              </h4>
              <p className="text-xs text-ink-muted">
                {context
                  ? "Analyzing your CEFR level and common errors to build 5 customized questions."
                  : "Building 5 questions for your practice set."}
              </p>
            </div>
          </div>
        )}

        {!isGenerating && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line bg-white/70 p-12 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-800">
              <Sparkles size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                Ready to strengthen{" "}
                {context?.weakestSkill?.name || "your skills"}?
              </h4>
              <p className="text-xs text-ink-muted">
                Click below to have HELIX AI generate a targeted 5-question
                workout set.
              </p>
            </div>
            <Button
              variant="primary"
              icon={RefreshCw}
              onClick={onRegenerate}
              className="mt-2"
            >
              Generate Practice Questions
            </Button>
          </div>
        )}

        {/* Question Cards (Matches PlacementTakePage style) */}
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-800">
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
