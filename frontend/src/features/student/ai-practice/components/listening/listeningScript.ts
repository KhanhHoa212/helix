/** What the live script under the video is made of, and the choice between following it and hiding it. */

/** The few fields of a sentence and a question the script needs (so it can be tested without the API types). */
export interface ScriptSentence {
  id: string;
  text: string;
  startSeconds: number;
  endSeconds: number;
}

export interface ScriptQuestion {
  startSeconds: number;
  endSeconds: number;
}

/**
 * "follow": the script runs along with the video, and the part that answers a question stays hidden until the
 * student has answered it. "hide": no script while listening; the sentence shows only after the answer.
 */
export type ScriptMode = "follow" | "hide";

/** A sentence the student may read. `questionIndex` is set when it is (part of) the answer to a question. */
export interface ScriptLine {
  kind: "line";
  key: string;
  sentence: ScriptSentence;
  questionIndex?: number;
}

/**
 * A sentence that answers a question the student has not answered yet. It is a line like any other (with its time
 * and its question mark), but its words are replaced by a mask: the text itself is not in the row at all.
 */
export interface HiddenScriptLine {
  kind: "hidden";
  key: string;
  questionIndex: number;
  startSeconds: number;
  /** "•••• ••• •••••": as many words as the sentence has, none of its letters. */
  mask: string;
}

export type ScriptRow = ScriptLine | HiddenScriptLine;

/** A tiny allowance so a sentence that starts a hair before the player's clock still counts. */
const EDGE = 0.05;

/** The video must be this far into a sentence before it is listed. */
const HEARD_AFTER = 0.1;

/**
 * The question a sentence answers, or -1. A sentence belongs to a question when it starts inside that question's
 * evidence (one to three sentences) — the same rule the review transcript uses to mark Q1, Q2…
 */
export function questionIndexOf(
  sentence: Pick<ScriptSentence, "startSeconds">,
  questions: readonly ScriptQuestion[],
): number {
  return questions.findIndex(
    (q) =>
      sentence.startSeconds >= q.startSeconds - EDGE &&
      sentence.startSeconds < q.endSeconds - EDGE,
  );
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * Covers a sentence: one group of bullets per word, so it reads like a redacted line of the same length. The size of
 * each group does not follow the real word (that would give hints); it only varies, the same way every time.
 */
export function maskSentence(words: number, seed: number): string {
  const groups: string[] = [];
  for (let i = 0; i < words; i++) {
    const size = 3 + ((Math.floor(seed) + i * 7 + words) % 5);
    groups.push("•".repeat(size));
  }
  return groups.join(" ");
}

/**
 * The rows to show: every sentence the video has already reached, in order. A sentence that answers a question for
 * which `isHidden` is true stays a row of its own with its time, but its words are masked; the real words are not put
 * in the row at all, so they cannot be read from the page.
 */
export function buildScriptRows(
  sentences: readonly ScriptSentence[],
  questions: readonly ScriptQuestion[],
  isHidden: (questionIndex: number) => boolean,
  reachedSeconds: number,
): ScriptRow[] {
  const rows: ScriptRow[] = [];
  for (const sentence of sentences) {
    // A sentence is there once the video is a moment into it. The video pauses at the very end of an answer, which is
    // also where the next sentence starts, and that one must not show before it has been heard.
    if (sentence.startSeconds >= reachedSeconds - HEARD_AFTER) continue;
    const qi = questionIndexOf(sentence, questions);
    if (qi >= 0 && isHidden(qi)) {
      rows.push({
        kind: "hidden",
        // The same key the line gets once it opens, so the row stays where it is and just fills in.
        key: sentence.id,
        questionIndex: qi,
        startSeconds: sentence.startSeconds,
        mask: maskSentence(
          wordCount(sentence.text),
          sentence.startSeconds * 10,
        ),
      });
    } else {
      rows.push({
        kind: "line",
        key: sentence.id,
        sentence,
        questionIndex: qi >= 0 ? qi : undefined,
      });
    }
  }
  return rows;
}

/** The row being spoken now: the last one that has started. */
export function activeRowKey(
  rows: readonly ScriptRow[],
  timeSeconds: number,
): string | undefined {
  let active: string | undefined;
  for (const row of rows) {
    const start =
      row.kind === "line" ? row.sentence.startSeconds : row.startSeconds;
    if (start <= timeSeconds) active = row.key;
  }
  return active;
}

/** 75 → "1:15". */
export function formatClock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const MODE_KEY = "helix.listening.scriptMode";

export function readScriptMode(): ScriptMode {
  try {
    return window.localStorage.getItem(MODE_KEY) === "hide" ? "hide" : "follow";
  } catch {
    return "follow";
  }
}

export function saveScriptMode(mode: ScriptMode) {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Storage blocked: the choice just is not remembered.
  }
}
