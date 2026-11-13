import { useState } from "react";
import { CheckCircle2, Search, Sparkles, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import type { FactDetectiveChallenge } from "../../types/listening";

interface FactDetectiveChallengeViewProps {
  challenge: FactDetectiveChallenge;
  onCompleted: () => void;
  onReplaySegment: () => void;
}

export function FactDetectiveChallengeView({
  challenge,
  onCompleted,
  onReplaySegment,
}: FactDetectiveChallengeViewProps) {
  const [selectedAnswer, setSelectedAnswer] = useState<
    "True" | "False" | "Not Given" | null
  >(null);
  const [isRevealed, setIsRevealed] = useState(false);

  const isCorrect = selectedAnswer === challenge.answer;

  const handleCheck = () => {
    if (!selectedAnswer) return;
    setIsRevealed(true);
  };

  const options: Array<{
    id: "True" | "False" | "Not Given";
    label: string;
    sublabel: string;
  }> = [
    {
      id: "True",
      label: "TRUE (Đúng)",
      sublabel: "Information directly agrees with the audio",
    },
    {
      id: "False",
      label: "FALSE (Sai)",
      sublabel: "Information directly contradicts the audio",
    },
    {
      id: "Not Given",
      label: "NOT GIVEN (Không có)",
      sublabel: "The speaker never mentions this information",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header Badge */}
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-1">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
          <Search size={15} />
          <span>Fact Detective (True / False / Not Given)</span>
        </div>
        <p className="text-xs text-slate-600">
          Test your critical listening skills! Decide if the statement matches what the speaker actually said.
        </p>
      </div>

      {/* Statement Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          Statement to analyze:
        </span>
        <p className="text-base font-bold text-slate-900 leading-snug">
          "{challenge.statement}"
        </p>
      </div>

      {/* 3 Options */}
      <div className="space-y-2.5">
        {options.map((opt) => {
          const isSelected = selectedAnswer === opt.id;
          const isRight = opt.id === challenge.answer;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={isRevealed}
              onClick={() => setSelectedAnswer(opt.id)}
              className={cn(
                "flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer",
                !isRevealed &&
                  (isSelected
                    ? "border-indigo-600 bg-indigo-50/80 text-indigo-950 shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-slate-50"),
                isRevealed &&
                  isRight &&
                  "border-emerald-500 bg-emerald-50 text-emerald-950 font-bold",
                isRevealed &&
                  isSelected &&
                  !isRight &&
                  "border-rose-400 bg-rose-50 text-rose-950 font-bold",
              )}
            >
              <div className="space-y-0.5">
                <span className="block text-xs sm:text-sm font-extrabold">
                  {opt.label}
                </span>
                <span className="block text-[11px] text-slate-500 font-medium">
                  {opt.sublabel}
                </span>
              </div>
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

      {/* Check / Continue */}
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
            disabled={!selectedAnswer}
            onClick={handleCheck}
          >
            Check Decision
          </Button>
        </div>
      ) : (
        <div className="space-y-3 pt-2">
          <div
            className={cn(
              "rounded-xl border p-4 text-xs space-y-2",
              isCorrect
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-amber-200 bg-amber-50/80 text-amber-950",
            )}
          >
            <div className="flex items-center gap-1.5 font-extrabold text-sm">
              <Sparkles size={16} />
              <span>
                {isCorrect
                  ? "Sharp detective work! Correct decision."
                  : `Incorrect. The correct answer is: ${challenge.answer}.`}
              </span>
            </div>

            {challenge.evidenceSnippet && (
              <div className="rounded-lg bg-white/80 p-2.5 border border-slate-200/60 font-medium">
                🔍 <strong>Evidence from transcript:</strong> "
                {challenge.evidenceSnippet}"
              </div>
            )}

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
