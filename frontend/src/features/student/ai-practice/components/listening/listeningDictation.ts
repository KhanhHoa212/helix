import type {
  ListeningDictation,
  ListeningDictationStatus,
} from "../../types/listening";
import { markHeardWords, spokenWords, textTokens } from "./listeningText";

/** How a kind of dictation mistake is named in the summary, and what to listen for next time (in Vietnamese). */
const CATEGORIES: Record<
  Exclude<ListeningDictationStatus, "correct">,
  { label: string; tip: string }
> = {
  ending: {
    label: "Word endings (-s, -ed)",
    tip: "Âm cuối -s/-ed rất nhẹ khi nói nhanh. Nghe kỹ cuối từ và để ý ngữ pháp: số nhiều, ngôi thứ ba, quá khứ.",
  },
  function_word: {
    label: "Small grammar words",
    tip: "Các từ ngắn như a, the, to, of, is, have thường bị nói lướt và dính vào từ bên cạnh.",
  },
  number: {
    label: "Numbers",
    tip: "Phân biệt -teen (nhấn âm cuối: thirTEEN) và -ty (nhấn âm đầu: THIRty).",
  },
  spelling: {
    label: "Spelling",
    tip: "Bạn đã nghe ra từ, nhưng viết sai chính tả.",
  },
  missed: {
    label: "Words left out",
    tip: "Có từ bị bỏ sót. Đếm số từ của câu và nghe lại để tìm chỗ thiếu.",
  },
  wrong_word: {
    label: "Different word heard",
    tip: "Bạn nghe thành một từ khác. Hãy nghe chậm lại đoạn đó và để ý ngữ cảnh.",
  },
  extra: {
    label: "Extra words",
    tip: "Có từ được gõ thêm mà câu không có.",
  },
};

export const dictationCategory = (status: ListeningDictationStatus) =>
  status === "correct"
    ? { label: "Right", tip: "" }
    : (CATEGORIES[status] ?? { label: status, tip: "" });

/**
 * A sentence is done when it is typed in full: every word, none too many, each spelled right (capitals,
 * punctuation and the way a contraction or a number is written do not matter). Stricter than the grade, which forgives
 * a slip: here the student fixes it, with the sentence in front of them.
 */
export function dictationSolved(
  text: string,
  typed: string | null | undefined,
) {
  const want = textTokens(text);
  const got = textTokens(typed);
  return (
    want.length > 0 &&
    want.length === got.length &&
    want.every((token, i) => token === got[i])
  );
}

/**
 * After a try that is not right yet: which words of the sentence to show, and the word to fix now. That word is the
 * first one this try did not get right. If it is still hidden it is shown as the hint, the only new word; if it is
 * already shown (given before, or typed right in an earlier try and left out now), it is marked again and no new word
 * appears. So the next word only shows once every word before it is typed right. Words heard in this try are shown
 * too, and nothing shown is hidden again. A word with a slip in spelling counts as heard (it is shown) but is still
 * the word to fix. `hint` is -1 when every word is typed exactly (the try then only has extra words).
 */
export function revealAfterTry(
  text: string,
  typed: string,
  shown: readonly number[],
): { shown: number[]; hint: number } {
  const words = markHeardWords(text, typed);
  const next = new Set(shown);
  words.forEach((word, i) => {
    if (word.heard) next.add(i);
  });
  // The word to fix is the first one not typed exactly: a slip in spelling ("felling" for "feeling") is marked too.
  const hint = markHeardWords(text, typed, true).findIndex(
    (word) => !word.heard,
  );
  if (hint >= 0) next.add(hint);
  return { shown: [...next].sort((a, b) => a - b), hint };
}

/** A piece of a sentence to draw: a word (shown, or a blank as long as it), or what lies between words. */
export interface SentencePart {
  text: string;
  /** The word's place in the sentence; absent for spaces and punctuation between words. */
  word?: number;
  hidden?: boolean;
}

/**
 * The sentence with the words not shown yet as blanks, one `_` a letter, punctuation kept ("Dolphins ____ a lot.").
 */
export function sentenceParts(
  text: string,
  shown: readonly number[],
): SentencePart[] {
  const visible = new Set(shown);
  const parts: SentencePart[] = [];
  let at = 0;
  spokenWords(text).forEach((word, i) => {
    if (word.index > at) parts.push({ text: text.slice(at, word.index) });
    if (visible.has(i)) parts.push({ text: word.text, word: i });
    else {
      const blank = (c: string) => (/[\p{L}\p{Nd}]/u.test(c) ? "_" : c);
      parts.push({
        text: Array.from(word.text).map(blank).join(""),
        word: i,
        hidden: true,
      });
    }
    at = word.index + word.length;
  });
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** Right words as a whole percentage (0 when there are no words). */
export const wordShare = (correct: number, total: number) =>
  total > 0 ? Math.round((correct / total) * 100) : 0;

/** One sentence as the student left it: what they typed, how often they played it again, and whether they used the hint. */
export interface DictationTyped {
  text: string;
  replays: number;
  hintUsed: boolean;
}

/** Where a student stopped in the script of a video: the sentences checked so far, by id. */
export interface DictationProgress {
  dictation: ListeningDictation;
  done: Record<string, DictationTyped>;
  savedAt: number;
}

/**
 * A whole script takes a while, so an unfinished dictation is kept in this browser (per student and video) to let the
 * student stop and come back. The server grades against the video's script, not a token, so it never expires there;
 * it is dropped once saved, or after a month.
 */
const DICTATION_KEEP_FOR_MS = 30 * 24 * 60 * 60 * 1000;

const dictationKeyOf = (userId: number | string, videoId: string) =>
  `helix.listening.dictation.${userId}.${videoId}`;

export function readDictationProgress(
  userId: number | string | null | undefined,
  videoId: string,
): DictationProgress | null {
  if (!userId) return null;
  try {
    const raw = window.localStorage.getItem(dictationKeyOf(userId, videoId));
    if (!raw) return null;
    const progress = JSON.parse(raw) as DictationProgress;
    const usable =
      progress?.dictation?.videoId === videoId &&
      typeof progress.dictation.dictationId === "string" &&
      Array.isArray(progress.dictation.items) &&
      typeof progress.done === "object" &&
      Date.now() - progress.savedAt < DICTATION_KEEP_FOR_MS;
    if (!usable) {
      window.localStorage.removeItem(dictationKeyOf(userId, videoId));
      return null;
    }
    return progress;
  } catch {
    return null;
  }
}

export function saveDictationProgress(
  userId: number | string | null | undefined,
  progress: Omit<DictationProgress, "savedAt">,
) {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      dictationKeyOf(userId, progress.dictation.videoId),
      JSON.stringify({ ...progress, savedAt: Date.now() }),
    );
  } catch {
    // Private mode / full or blocked storage: the student just cannot continue later.
  }
}

export function clearDictationProgress(
  userId: number | string | null | undefined,
  videoId: string,
) {
  if (!userId) return;
  try {
    window.localStorage.removeItem(dictationKeyOf(userId, videoId));
  } catch {
    // Nothing to clean up.
  }
}
