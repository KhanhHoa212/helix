import type { AiWordPronunciation } from "../types";

/** One piece of a sentence: plain text, or a word that has a pronunciation score. */
export interface LineToken {
  text: string;
  word?: AiWordPronunciation;
  /** Position of the matched word in the scored words (stable key for selection). */
  index?: number;
}

/**
 * Lays the scored words (from pronunciation-service) over the sentence text, keeping its
 * punctuation and spacing. Words are matched in order, so a repeated word ("the price price")
 * gets its own score each time.
 */
export function colourLine(
  content: string,
  words?: AiWordPronunciation[] | null,
): LineToken[] {
  const parts = content.split(/([A-Za-z0-9']+)/).filter((part) => part !== "");
  let cursor = 0;
  return parts.map((text) => {
    if (!words?.length || !/^[A-Za-z0-9']+$/.test(text)) return { text };
    const key = text.toLowerCase();
    const found = words.findIndex(
      (w, i) => i >= cursor && w.word.toLowerCase() === key,
    );
    if (found < 0) return { text };
    cursor = found + 1;
    return { text, word: words[found], index: found };
  });
}

export const isWeak = (word: AiWordPronunciation) => word.status !== "good";

/**
 * Marked words:
 * Warning (almost there): Warm amber highlight with bottom border
 * Bad (needs work): Gentle rose highlight with bottom border (no harsh wavy squiggles)
 */
export const WORD_STYLE: Record<"warning" | "bad", string> = {
  warning:
    "bg-amber-100/90 text-amber-950 font-medium border-b-2 border-amber-500 rounded-sm px-1 hover:bg-amber-200/90 transition-colors shadow-2xs",
  bad: "bg-rose-100/90 text-rose-950 font-medium border-b-2 border-rose-500 rounded-sm px-1 hover:bg-rose-200/90 transition-colors shadow-2xs",
};
