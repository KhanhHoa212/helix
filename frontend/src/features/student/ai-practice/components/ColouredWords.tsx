import { useState } from "react";
import { Volume2 } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { WORD_STYLE, colourLine, isWeak } from "../utils/wordColour";
import type { AiWordPronunciation } from "../types";

/** What a tapped word shows: its phonetic spelling, its score and a way to hear it. */
export function WordDetail({
  word,
  onSpeak,
}: {
  word: AiWordPronunciation;
  onSpeak: (text: string) => void;
}) {
  return (
    <div
      role="status"
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-sm"
    >
      <span className="font-semibold text-ink">{word.word}</span>
      {word.targetIpa && (
        <span className="font-mono text-ink-muted">{word.targetIpa}</span>
      )}
      <span className="text-ink-muted">{word.score} / 100</span>
      <button
        type="button"
        onClick={() => onSpeak(word.word)}
        className="ml-auto inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-brand-200 bg-white px-3.5 text-[13px] font-semibold text-brand-800 transition-colors hover:bg-brand-100"
      >
        <Volume2 size={14} aria-hidden />
        Hear it
      </button>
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
