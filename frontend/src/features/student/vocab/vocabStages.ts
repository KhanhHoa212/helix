/**
 * The 23 TOEIC lists are stages of one ocean journey, grouped by depth.
 * Names live in the locale files under vocab.stages.{n}.
 */
export type VocabTier = "shallow" | "reef" | "deep";

export function tierOf(list: number): VocabTier {
  if (list <= 8) return "shallow";
  if (list <= 16) return "reef";
  return "deep";
}

export const VOCAB_TIERS: { tier: VocabTier; lists: number[] }[] = [
  { tier: "shallow", lists: [1, 2, 3, 4, 5, 6, 7, 8] },
  { tier: "reef", lists: [9, 10, 11, 12, 13, 14, 15, 16] },
  { tier: "deep", lists: [17, 18, 19, 20, 21, 22, 23] },
];

export const stageOf = (list: number) => ({ list, tier: tierOf(list) });

/** Two-digit stage number used as a quiet label: 01, 02 ... 23. */
export const stageNumber = (list: number) => String(list).padStart(2, "0");

/** The lesson after this one, across stages; null after the last lesson. */
export function nextLesson(list: number, lesson: number) {
  if (lesson < 3) return { list, lesson: lesson + 1 };
  if (list < 23) return { list: list + 1, lesson: 1 };
  return null;
}
