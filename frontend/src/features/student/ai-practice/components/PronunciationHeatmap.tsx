import { useState } from "react";
import { AlertCircle, CheckCircle2, HelpCircle, Volume2, X } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { AiPronunciationScores, AiWordPronunciation } from "../types";

interface PronunciationHeatmapProps {
  words: AiWordPronunciation[];
  /** Acoustic summary from pronunciation-service; shown above the heatmap when present. */
  scores?: AiPronunciationScores | null;
  onSpeakWord?: (word: string) => void;
  speakingWord?: string | null;
  className?: string;
}

export function PronunciationHeatmap({
  words,
  scores = null,
  onSpeakWord,
  speakingWord = null,
  className,
}: PronunciationHeatmapProps) {
  const [selectedWordIndex, setSelectedWordIndex] = useState<number | null>(null);

  if (!words || words.length === 0) return null;

  const selectedWord =
    selectedWordIndex !== null ? words[selectedWordIndex] ?? null : null;

  const handleWordClick = (index: number) => {
    setSelectedWordIndex((prev) => (prev === index ? null : index));
  };

  const getStatusChipClass = (item: AiWordPronunciation, isSelected: boolean) => {
    const isGood = item.status === "good" || item.score >= 85;
    const isWarning =
      !isGood && (item.status === "warning" || (item.score >= 60 && item.score < 85));

    if (isGood) {
      return cn(
        "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/60",
        isSelected && "ring-2 ring-emerald-500 bg-emerald-100",
      );
    }
    if (isWarning) {
      return cn(
        "border-amber-300 bg-amber-50 text-amber-900 font-medium hover:bg-amber-100/70",
        isSelected && "ring-2 ring-amber-500 bg-amber-100",
      );
    }
    // Bad (< 60)
    return cn(
      "border-rose-300 bg-rose-50 text-rose-900 font-semibold underline decoration-rose-500 decoration-wavy decoration-1 underline-offset-4 hover:bg-rose-100/70",
      isSelected && "ring-2 ring-rose-500 bg-rose-100",
    );
  };

  return (
    <div className={cn("space-y-2.5", className)}>
      {/* Legend & Guide bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-ink-muted">
        <span className="font-semibold text-brand-900">
          Pronunciation Heatmap:
        </span>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            &ge;85 Accurate
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            60-84 Notice stress
          </span>
          <span className="inline-flex items-center gap-1 text-rose-700">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            &lt;60 Needs practice
          </span>
        </div>
      </div>

      {/* Acoustic score summary (pronunciation-service GOP) */}
      {scores && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {[
            { label: "Pronunciation", value: scores.overallScore },
            { label: "Fluency", value: scores.fluencyScore },
            { label: "Completeness", value: scores.completenessScore },
          ].map(({ label, value }) => (
            <span
              key={label}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold",
                value >= 85
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : value >= 60
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-rose-300 bg-rose-50 text-rose-900",
              )}
            >
              {label}
              <span className="font-mono">{value}</span>
            </span>
          ))}
          <span className="text-ink-muted">
            {scores.speechRateSps.toFixed(1)} syllables/s
          </span>
        </div>
      )}

      {scores?.reliability === "uncertain" && (
        <p className="text-[11px] text-amber-800">
          This recording does not seem to match the sentence we transcribed, so these scores are only a hint and do not
          count toward your call score.
        </p>
      )}

      {/* Words Heatmap Container */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line/70 bg-white p-2.5 shadow-xs">
        {words.map((item, index) => {
          const isSelected = selectedWordIndex === index;
          const isGood = item.status === "good" || item.score >= 85;
          const isWarning =
            !isGood &&
            (item.status === "warning" || (item.score >= 60 && item.score < 85));

          return (
            <button
              key={`${item.word}-${index}`}
              type="button"
              onClick={() => handleWordClick(index)}
              title={`Score: ${item.score}/100 - Click to inspect phonetics`}
              className={cn(
                "group inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-all cursor-pointer",
                getStatusChipClass(item, isSelected),
              )}
            >
              <span>{item.word}</span>
              <span className="text-[10px] font-mono opacity-65 group-hover:opacity-100">
                {item.score}
              </span>
              {isGood ? (
                <CheckCircle2 size={10} className="text-emerald-600 opacity-60" />
              ) : isWarning ? (
                <HelpCircle size={10} className="text-amber-600" />
              ) : (
                <AlertCircle size={10} className="text-rose-600" />
              )}
            </button>
          );
        })}
      </div>

      {/* Detailed Phonetic Inspector Card */}
      {selectedWord && (
        <div
          className={cn(
            "relative rounded-xl border p-3 text-xs shadow-xs space-y-2 animate-in fade-in-50 duration-150",
            selectedWord.score >= 85
              ? "border-emerald-200 bg-emerald-50/60 text-emerald-950"
              : selectedWord.score >= 60
                ? "border-amber-200 bg-amber-50/70 text-amber-950"
                : "border-rose-200 bg-rose-50/80 text-rose-950",
          )}
        >
          {/* Top row: Word name + Score badge + Play Audio + Close */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight">
                &ldquo;{selectedWord.word}&rdquo;
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide",
                  selectedWord.score >= 85
                    ? "bg-emerald-200 text-emerald-900"
                    : selectedWord.score >= 60
                      ? "bg-amber-200 text-amber-900"
                      : "bg-rose-200 text-rose-900",
                )}
              >
                {selectedWord.score}/100 •{" "}
                {selectedWord.score >= 85
                  ? "Accurate"
                  : selectedWord.score >= 60
                    ? "Notice stress"
                    : "Needs practice"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {onSpeakWord && (() => {
                const isWordSpeaking =
                  Boolean(
                    speakingWord &&
                      speakingWord.trim().toLowerCase() ===
                        selectedWord.word.trim().toLowerCase(),
                  );
                return (
                  <button
                    type="button"
                    onClick={() => onSpeakWord(selectedWord.word)}
                    title={
                      isWordSpeaking
                        ? "Playing model pronunciation"
                        : "Listen to model pronunciation"
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-all cursor-pointer shadow-xs",
                      isWordSpeaking
                        ? "border-brand-500 bg-brand-100 text-brand-900 ring-2 ring-brand-500/30 animate-pulse"
                        : "border-brand-200 bg-white text-brand-800 hover:bg-brand-50",
                    )}
                  >
                    <Volume2 size={13} className="text-brand-600" />
                    <span>Model</span>
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => setSelectedWordIndex(null)}
                aria-label="Close details"
                className="grid h-6 w-6 place-items-center rounded text-ink-muted hover:bg-black/5 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Per-phoneme acoustic scores (GOP) */}
          {selectedWord.phones && selectedWord.phones.length > 0 && (
            <div className="pt-1 border-t border-black/5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle block">
                Sounds (acoustic score):
              </span>
              <div className="flex flex-wrap gap-1">
                {selectedWord.phones.map((phone, phoneIndex) => (
                  <span
                    key={`${phone.phone}-${phoneIndex}`}
                    title={`/${phone.phone}/ — ${phone.score}/100`}
                    className={cn(
                      "inline-flex items-baseline gap-1 rounded-md border bg-white/80 px-1.5 py-0.5",
                      phone.score >= 85
                        ? "border-emerald-200 text-emerald-800"
                        : phone.score >= 60
                          ? "border-amber-300 text-amber-900"
                          : "border-rose-300 text-rose-900 font-semibold",
                    )}
                  >
                    <span className="font-mono text-xs">/{phone.phone}/</span>
                    <span className="text-[10px] font-mono opacity-70">{phone.score}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {selectedWord.targetIpa && (
            <div className="pt-1 border-t border-black/5 text-[11px]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">Target IPA: </span>
              <span className="font-mono text-xs font-semibold text-emerald-800">{selectedWord.targetIpa}</span>
            </div>
          )}

          {/* Specific Phonetic Issue / Suggestion */}
          {selectedWord.issue && (
            <div className="text-[11px] leading-relaxed pt-0.5">
              <strong className="font-bold">Phonetic note:</strong>{" "}
              <span>{selectedWord.issue}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
