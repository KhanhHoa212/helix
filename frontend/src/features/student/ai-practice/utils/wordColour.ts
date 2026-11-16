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

/** Marked words: yellow = almost there, red wavy = needs work (never colour alone). */
export const WORD_STYLE: Record<"warning" | "bad", string> = {
  warning: "bg-yellow-100 shadow-[inset_0_-2px_0_#e0a100] hover:bg-yellow-200",
  bad: "bg-red-100 underline decoration-red-700 decoration-wavy decoration-[1.5px] underline-offset-[5px] hover:bg-red-200",
};
