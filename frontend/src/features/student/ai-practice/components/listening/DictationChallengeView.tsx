import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Headphones,
  HelpCircle,
  Lightbulb,
  Lock,
  RefreshCw,
  Sparkles,
  Unlock,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import type { DictationChallenge } from "../../types/listening";

interface DictationChallengeViewProps {
  challenge: DictationChallenge;
  onCompleted: () => void;
  onReplaySegment: () => void;
}

function normalizeSentence(str: string): string {
  return str
    .toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Levenshtein similarity ratio between 0 and 100
function computeSimilarity(a: string, b: string): number {
  const s1 = normalizeSentence(a);
  const s2 = normalizeSentence(b);

  if (s1 === s2) return 100;
  if (!s1.length || !s2.length) return 0;

  const matrix: number[][] = [];
  for (let i = 0; i <= s2.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= s1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= s2.length; i++) {
    for (let j = 1; j <= s1.length; j++) {
      if (s2.charAt(i - 1) === s1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1,
        );
      }
    }
  }

  const distance = matrix[s2.length][s1.length];
  const maxLen = Math.max(s1.length, s2.length);
  return Math.round(((maxLen - distance) / maxLen) * 100);
}

export function DictationChallengeView({
  challenge,
  onCompleted,
  onReplaySegment,
}: DictationChallengeViewProps) {
  const [userInput, setUserInput] = useState("");
  const [attemptCount, setAttemptCount] = useState(0);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2 | 3>(0);
  const [similarity, setSimilarity] = useState<number | null>(null);
  const [isPassed, setIsPassed] = useState(false);

  const targetWords = useMemo(() => {
    return challenge.targetSentence.trim().split(/\s+/);
  }, [challenge.targetSentence]);

  // Progressive Hint 1: dashes representation
  const hint1Dashes = useMemo(() => {
    return targetWords
      .map((w) => {
        const clean = w.replace(/[.,!?;:"']/g, "");
        return "_ ".repeat(clean.length).trim();
      })
      .join("   ");
  }, [targetWords]);

  // Progressive Hint 2: First letters of each word
  const hint2Initials = useMemo(() => {
    return targetWords
      .map((w) => {
        const clean = w.replace(/[.,!?;:"']/g, "");
        if (!clean.length) return w;
        return clean[0] + "_".repeat(Math.max(0, clean.length - 1));
      })
      .join(" ");
  }, [targetWords]);

  const handleCheck = () => {
    if (!userInput.trim()) return;

    const nextAttempt = attemptCount + 1;
    setAttemptCount(nextAttempt);

    const score = computeSimilarity(userInput, challenge.targetSentence);
    setSimilarity(score);

    const threshold = challenge.allowedTolerancePercent ?? 95;
    if (score >= threshold) {
      setIsPassed(true);
    } else {
      // Auto-unlock progressive hints as attempts increase
      if (nextAttempt >= 1 && hintLevel < 1) setHintLevel(1);
      if (nextAttempt >= 2 && hintLevel < 2) setHintLevel(2);
      if (nextAttempt >= 3 && hintLevel < 3) setHintLevel(3);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !isPassed) {
      e.preventDefault();
      handleCheck();
    }
  };

  // Render colored word comparison for Hint Level 3
  const renderWordDiff = () => {
    const userWords = userInput.trim().split(/\s+/);
    return (
      <div className="flex flex-wrap gap-2 text-xs">
        {targetWords.map((tWord, idx) => {
          const uWord = userWords[idx] || "";
          const isMatch =
            normalizeSentence(uWord) === normalizeSentence(tWord);

          return (
            <span
              key={`diff-${idx}`}
              className={cn(
                "rounded-md px-2 py-1 font-bold transition-all",
                isMatch
                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                  : "bg-rose-100 text-rose-800 border border-rose-300",
              )}
            >
              {isMatch ? tWord : `${uWord || "___"} (${tWord})`}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Badge */}
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
            <Headphones size={15} />
            <span>Dictation English (Chép chính tả)</span>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold",
              isPassed
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800",
            )}
          >
            {isPassed ? (
              <>
                <Unlock size={12} /> UNLOCKED
              </>
            ) : (
              <>
                <Lock size={12} /> GATE ACTIVE
              </>
            )}
          </span>
        </div>
        <p className="text-xs text-slate-600">
          Listen carefully and type exactly what the speaker says. You must get
          at least 95% accuracy to unlock the next segment!
        </p>
      </div>

      {/* Target Audio Replay Prompt */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-700">
            <Volume2 size={16} />
          </div>
          <span className="text-xs font-bold text-slate-700">
            Replay this segment as many times as you need:
          </span>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          onClick={onReplaySegment}
          className="text-xs cursor-pointer"
        >
          Replay Audio
        </Button>
      </div>

      {/* Input Field */}
      <div className="space-y-2">
        <label
          htmlFor="dictation-input"
          className="text-xs font-extrabold text-slate-700"
        >
          Type what you hear:
        </label>
        <div className="relative">
          <input
            id="dictation-input"
            type="text"
            disabled={isPassed}
            value={userInput}
            onChange={(e) => setUserInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="e.g. Could I please get a large iced latte..."
            className={cn(
              "w-full rounded-xl border px-4 py-3 text-sm font-medium transition-all outline-none",
              !isPassed
                ? "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100"
                : "border-emerald-400 bg-emerald-50 text-emerald-950 font-bold",
            )}
          />
          {isPassed && (
            <CheckCircle2
              size={20}
              className="absolute right-3.5 top-3.5 text-emerald-600"
            />
          )}
        </div>
      </div>

      {/* Similarity & Status Feedback */}
      {similarity !== null && (
        <div
          className={cn(
            "rounded-xl border p-3 text-xs flex items-center justify-between",
            isPassed
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 font-bold"
              : "border-amber-300 bg-amber-50 text-amber-900",
          )}
        >
          <span>
            {isPassed
              ? "🎉 Accuracy: " + similarity + "% (Gate Unlocked!)"
              : "Current Accuracy: " +
                similarity +
                "% (Needs 95% to unlock)"}
          </span>
          <span className="text-[11px] font-semibold text-slate-500">
            Attempts: {attemptCount}
          </span>
        </div>
      )}

      {/* Progressive Hint Container */}
      {!isPassed && hintLevel > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
            <Lightbulb size={14} className="text-amber-600" />
            <span>Progressive Hints (Unlocked from attempts):</span>
          </div>

          {hintLevel >= 1 && (
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-600">
                Hint 1: Word count ({targetWords.length} words):
              </span>
              <div className="font-mono text-xs font-bold text-slate-800 tracking-widest bg-white/80 p-2 rounded-lg border border-amber-100">
                {hint1Dashes}
              </div>
            </div>
          )}

          {hintLevel >= 2 && (
            <div className="space-y-1 pt-1">
              <span className="text-[11px] font-bold text-slate-600">
                Hint 2: First letters of each word:
              </span>
              <div className="font-mono text-xs font-bold text-indigo-900 bg-white/80 p-2 rounded-lg border border-amber-100">
                {hint2Initials}
              </div>
            </div>
          )}

          {hintLevel >= 3 && (
            <div className="space-y-1 pt-1">
              <span className="text-[11px] font-bold text-slate-600">
                Hint 3: Word-by-word comparison:
              </span>
              <div className="bg-white/80 p-2.5 rounded-lg border border-amber-100">
                {renderWordDiff()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Vietnamese Meaning Support */}
      {challenge.vietnameseMeaning && (
        <p className="text-xs text-slate-500 italic">
          💡 Gợi ý nghĩa: "{challenge.vietnameseMeaning}"
        </p>
      )}

      {/* Action Buttons */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onReplaySegment}
          className="text-xs text-slate-600"
        >
          Replay this segment
        </Button>

        {!isPassed ? (
          <Button
            type="button"
            variant="primary"
            disabled={!userInput.trim()}
            onClick={handleCheck}
          >
            Check & Unlock Gate
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            onClick={onCompleted}
          >
            Continue to Next Segment →
          </Button>
        )}
      </div>
    </div>
  );
}
