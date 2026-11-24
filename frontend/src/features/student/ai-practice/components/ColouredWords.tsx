import { useState } from "react";
import { Volume2 } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { WORD_STYLE, colourLine, isWeak } from "../utils/wordColour";
import type { AiWordPronunciation } from "../types";

/** What a tapped word shows: its phonetic spelling, its individual phoneme breakdown, its score and audio playback. */
export function WordDetail({
  word,
  onSpeak,
}: {
  word: AiWordPronunciation;
  onSpeak: (text: string) => void;
}) {
  const { t } = useTranslation();
  const isGood = word.status === "good" || word.score >= 85;
  const isWarning =
    !isGood && (word.status === "warning" || (word.score >= 60 && word.score < 85));

  return (
    <div
      role="status"
      className="mt-2.5 space-y-2 rounded-2xl border border-line-dark/60 bg-surface p-3.5 shadow-sm text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base font-bold text-ink">{word.word}</span>
          {word.targetIpa && (
            <span className="font-mono text-xs font-medium text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-100">
              /{word.targetIpa}/
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-bold",
              isGood
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : isWarning
                  ? "bg-amber-50 text-amber-900 border border-amber-200"
                  : "bg-rose-50 text-rose-900 border border-rose-200",
            )}
          >
            {word.score} / 100
          </span>
          <button
            type="button"
            onClick={() => onSpeak(word.word)}
            aria-label={`Hear pronunciation of ${word.word}`}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-brand-700 transition hover:bg-brand-50 hover:border-brand-300"
          >
            <Volume2 size={13} aria-hidden />
            {t("studentHome:fixIt.listen", "Hear it")}
          </button>
        </div>
      </div>

      {word.phones && word.phones.length > 0 && (
        <div className="pt-1 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-ink-muted mr-1">
            {t("studentHome:report.sounds", "Sounds:")}
          </span>
          {word.phones.map((p, idx) => {
            const pGood = p.status === "good" || p.score >= 85;
            const pWarning =
              !pGood && (p.status === "warning" || (p.score >= 60 && p.score < 85));

            return (
              <span
                key={`${p.phone}-${idx}`}
                title={`Sound /${p.phone}/: ${p.score}/100`}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold border",
                  pGood
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                    : pWarning
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-rose-300 bg-rose-50 text-rose-900",
                )}
              >
                /{p.phone}/
                <span className="text-[10px] font-sans opacity-70">
                  {p.score}
                </span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** One scored sentence: weak words are marked and tappable, one detail open at a time. */
export function ColouredSentence({
  text,
  words,
  onSpeak,
  className,
}: {
  text: string;
  words?: AiWordPronunciation[] | null;
  onSpeak: (text: string) => void;
  className?: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const tokens = colourLine(text, words);
  const picked = tokens.find((t) => t.word && t.index === selected)?.word;

  return (
    <div>
      <p className={cn("text-[17px] leading-relaxed text-ink", className)}>
        {tokens.map((token, i) => {
          if (!token.word || !isWeak(token.word)) {
            return <span key={i}>{token.text}</span>;
          }
          return (
            <button
              key={i}
              type="button"
              onClick={() =>
                setSelected((cur) =>
                  cur === token.index ? null : token.index!,
                )
              }
              aria-pressed={selected === token.index}
              aria-label={`${token.text}: ${token.word.status === "bad" ? "needs work" : "almost there"}, ${token.word.score} out of 100`}
              className={cn(
                "cursor-pointer rounded px-0.5 text-inherit transition-colors",
                WORD_STYLE[token.word.status as "warning" | "bad"],
                selected === token.index &&
                "outline outline-2 outline-offset-2 outline-brand-600",
              )}
            >
              {token.text}
            </button>
          );
        })}
      </p>
      {picked && <WordDetail word={picked} onSpeak={onSpeak} />}
    </div>
  );
}
