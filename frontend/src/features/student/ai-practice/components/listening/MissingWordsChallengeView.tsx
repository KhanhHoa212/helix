import { useState } from "react";
import { CheckCircle2, FileQuestion, Sparkles, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import type { MissingWordsChallenge } from "../../types/listening";

interface MissingWordsChallengeViewProps {
  challenge: MissingWordsChallenge;
  onCompleted: () => void;
  onReplaySegment: () => void;
}

export function MissingWordsChallengeView({
  challenge,
  onCompleted,
  onReplaySegment,
}: MissingWordsChallengeViewProps) {
  // Store user answer for each blank index
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [activeBlankIndex, setActiveBlankIndex] = useState<number>(0);
  const [isRevealed, setIsRevealed] = useState(false);

  const totalBlanks = challenge.missingWords.length;

  const handlePickWord = (word: string) => {
    if (isRevealed) return;
    setAnswers((prev) => ({ ...prev, [activeBlankIndex]: word }));
    // Move to next unfilled blank
    const nextIndex = (activeBlankIndex + 1) % totalBlanks;
    setActiveBlankIndex(nextIndex);
  };

  const handleRemoveWord = (index: number) => {
    if (isRevealed) return;
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
    setActiveBlankIndex(index);
  };

  const allFilled = challenge.missingWords.every(
    (_, i) => Boolean(answers[i]?.trim()),
  );

  const isAllCorrect = challenge.missingWords.every(
    (target, i) =>
      answers[i]?.trim().toLowerCase() === target.trim().toLowerCase(),
  );

  const handleCheck = () => {
    if (!allFilled) return;
    setIsRevealed(true);
  };

  // Render sentence with clickable/fillable blanks
  const renderSentence = () => {
    // Splits sentence by [blank_1], [blank_2], etc.
    const parts = challenge.sentenceWithBlanks.split(/(\[blank_\d+\])/g);

    return (
      <div className="flex flex-wrap items-baseline gap-2 text-sm sm:text-base font-medium leading-loose text-slate-800">
        {parts.map((part, pIdx) => {
          const match = part.match(/\[blank_(\d+)\]/);
          if (match) {
            const blankIdx = parseInt(match[1], 10) - 1;
            const currentAnswer = answers[blankIdx];
            const targetWord = challenge.missingWords[blankIdx];
            const isCorrect =
              isRevealed &&
              currentAnswer?.trim().toLowerCase() ===
                targetWord.trim().toLowerCase();

            return (
              <button
                key={`blank-${blankIdx}-${pIdx}`}
                type="button"
                disabled={isRevealed}
                onClick={() => setActiveBlankIndex(blankIdx)}
                className={cn(
                  "inline-flex min-w-24 items-center justify-center rounded-xl border-2 px-3 py-1 text-center font-bold transition-all cursor-pointer",
                  !isRevealed &&
                    (activeBlankIndex === blankIdx
                      ? "border-indigo-600 bg-indigo-50/80 text-indigo-900 shadow-xs"
                      : "border-dashed border-slate-300 bg-white text-slate-700 hover:border-indigo-400"),
                  isRevealed &&
                    isCorrect &&
                    "border-emerald-500 bg-emerald-50 text-emerald-950 font-bold",
                  isRevealed &&
                    !isCorrect &&
                    "border-rose-400 bg-rose-50 text-rose-950 font-bold",
                )}
              >
                {currentAnswer ? (
                  <span>{currentAnswer}</span>
                ) : (
                  <span className="text-xs text-slate-400 font-normal">
                    (blank {blankIdx + 1})
                  </span>
                )}
              </button>
            );
          }
          return <span key={`text-${pIdx}`}>{part}</span>;
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-1">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
          <FileQuestion size={15} />
          <span>Missing Words (Gap Fill)</span>
        </div>
        <p className="text-xs text-slate-600">
          Listen to the dialogue and fill in the missing word(s) in the transcript.
        </p>
      </div>

      {/* Sentence with blanks */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        {renderSentence()}
      </div>

      {/* Word Bank */}
      {!isRevealed && (
        <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Word Bank (Select word for blank {activeBlankIndex + 1}):</span>
            {answers[activeBlankIndex] && (
              <button
                type="button"
                onClick={() => handleRemoveWord(activeBlankIndex)}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Clear current blank
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {challenge.wordBank.map((word, idx) => {
              const isUsed = Object.values(answers).includes(word);
              return (
                <button
                  key={`${word}-${idx}`}
                  type="button"
                  disabled={isUsed}
                  onClick={() => handlePickWord(word)}
                  className={cn(
                    "rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer shadow-2xs",
                    isUsed
                      ? "border-slate-200 bg-slate-200/60 text-slate-400 line-through cursor-not-allowed"
                      : "border-indigo-200 bg-white text-indigo-900 hover:border-indigo-500 hover:bg-indigo-50 active:scale-95",
                  )}
                >
                  {word}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Check / Continue Actions */}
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
            disabled={!allFilled}
            onClick={handleCheck}
          >
            Check Answers
          </Button>
        </div>
      ) : (
        <div className="space-y-3 pt-2">
          <div
            className={cn(
              "rounded-xl border p-3.5 text-xs space-y-1.5",
              isAllCorrect
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-amber-200 bg-amber-50/80 text-amber-950",
            )}
          >
            <div className="flex items-center gap-1.5 font-extrabold">
              <Sparkles size={14} />
              <span>
                {isAllCorrect
                  ? "Flawless! All blanks matched perfectly."
                  : `Answers: ${challenge.missingWords.join(", ")}`}
              </span>
            </div>
            <p className="leading-relaxed">{challenge.explanation}</p>
          </div>

          <div className="flex justify-end gap-2">
            {!isAllCorrect && (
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
