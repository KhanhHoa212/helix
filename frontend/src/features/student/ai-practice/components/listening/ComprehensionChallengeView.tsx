import { useState } from "react";
import { CheckCircle2, HelpCircle, Sparkles, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import type { ComprehensionChallenge } from "../../types/listening";

interface ComprehensionChallengeViewProps {
  challenge: ComprehensionChallenge;
  onCompleted: () => void;
  onReplaySegment: () => void;
}

export function ComprehensionChallengeView({
  challenge,
  onCompleted,
  onReplaySegment,
}: ComprehensionChallengeViewProps) {
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);

  const isCorrect = selectedOptionId === challenge.correctOptionId;

  const handleCheck = () => {
    if (!selectedOptionId) return;
    setIsRevealed(true);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
          <HelpCircle size={15} />
          <span>Listening & Understand (Comprehension)</span>
        </div>
        <h4 className="mt-2 text-base font-bold text-slate-900 leading-snug">
          {challenge.question}
        </h4>
      </div>

      {/* Options */}
      <div className="space-y-2.5">
        {challenge.options.map((option) => {
          const isSelected = selectedOptionId === option.id;
          const isRight = option.id === challenge.correctOptionId;

          return (
            <button
              key={option.id}
              type="button"
              disabled={isRevealed}
              onClick={() => setSelectedOptionId(option.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border p-3.5 text-left text-xs sm:text-sm font-medium transition-all cursor-pointer",
                !isRevealed &&
                  (isSelected
                    ? "border-indigo-600 bg-indigo-50/80 font-bold text-indigo-950 shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-slate-50"),
                isRevealed &&
                  isRight &&
                  "border-emerald-500 bg-emerald-50 font-bold text-emerald-950",
                isRevealed &&
                  isSelected &&
                  !isRight &&
                  "border-rose-400 bg-rose-50 font-bold text-rose-950",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-extrabold text-xs",
                  !isRevealed &&
                    (isSelected
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-slate-100 text-slate-600"),
                  isRevealed &&
                    isRight &&
                    "border-emerald-600 bg-emerald-600 text-white",
                  isRevealed &&
                    isSelected &&
                    !isRight &&
                    "border-rose-600 bg-rose-600 text-white",
                )}
              >
                {option.id}
              </span>
              <span className="flex-1">{option.text}</span>
              {isRevealed && isRight && (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              )}
              {isRevealed && isSelected && !isRight && (
                <XCircle size={18} className="text-rose-600 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Action / Explanation */}
      {!isRevealed ? (
        <div className="flex items-center justify-between gap-3 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReplaySegment}
            className="text-xs text-slate-600 hover:text-slate-900"
          >
            Replay this segment
          </Button>

          <Button
            type="button"
            variant="primary"
            disabled={!selectedOptionId}
            onClick={handleCheck}
          >
            Check Answer
          </Button>
        </div>
      ) : (
        <div className="space-y-3 pt-2">
          <div
            className={cn(
              "rounded-xl border p-3.5 text-xs space-y-1.5",
              isCorrect
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-amber-200 bg-amber-50/80 text-amber-950",
            )}
          >
            <div className="flex items-center gap-1.5 font-extrabold">
              <Sparkles size={14} />
              <span>
                {isCorrect
                  ? "Correct! Excellent listening."
                  : `Not quite. Correct option is ${challenge.correctOptionId}.`}
              </span>
            </div>
            <p className="leading-relaxed">{challenge.explanation}</p>
          </div>

          <div className="flex justify-end gap-2">
            {!isCorrect && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onReplaySegment}
              >
                Listen Again
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={onCompleted}
            >
              Continue to Next Segment →
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
