/**
 * The 23 TOEIC lists become stages of one ocean journey. Names live in the
 * locale files under vocab.stages.{n}; this file only holds the look.
 */
export type VocabTier = "shallow" | "reef" | "deep";

export type VocabStage = {
  list: number;
  tier: VocabTier;
  /** Gradient stops for the stage card. */
  from: string;
  to: string;
  /** A small sea creature drawn on the card. */
  emblem:
    | "shell"
    | "wave"
    | "star"
    | "fish"
    | "coral"
    | "pearl"
    | "anchor"
    | "crown";
};

const EMBLEMS: VocabStage["emblem"][] = [
  "shell",
  "wave",
  "coral",
  "star",
  "fish",
  "pearl",
  "anchor",
  "crown",
];

const TIER_COLORS: Record<VocabTier, [string, string][]> = {
  shallow: [
    ["#5eead4", "#0ea5e9"],
    ["#67e8f9", "#22d3ee"],
    ["#99f6e4", "#14b8a6"],
    ["#a5f3fc", "#38bdf8"],
  ],
  reef: [
    ["#fda4af", "#fb7185"],
    ["#fdba74", "#f97316"],
    ["#c4b5fd", "#8b5cf6"],
    ["#f9a8d4", "#ec4899"],
  ],
  deep: [
    ["#818cf8", "#4338ca"],
    ["#60a5fa", "#1d4ed8"],
    ["#a78bfa", "#6d28d9"],
    ["#38bdf8", "#0c4a6e"],
  ],
};

export function tierOf(list: number): VocabTier {
  if (list <= 8) return "shallow";
  if (list <= 16) return "reef";
  return "deep";
}

export const VOCAB_STAGES: VocabStage[] = Array.from({ length: 23 }, (_, i) => {
  const list = i + 1;
  const tier = tierOf(list);
  const palette = TIER_COLORS[tier];
  const [from, to] = palette[i % palette.length];
  return { list, tier, from, to, emblem: EMBLEMS[i % EMBLEMS.length] };
});

export const VOCAB_TIERS: { tier: VocabTier; lists: number[] }[] = [
  { tier: "shallow", lists: [1, 2, 3, 4, 5, 6, 7, 8] },
  { tier: "reef", lists: [9, 10, 11, 12, 13, 14, 15, 16] },
  { tier: "deep", lists: [17, 18, 19, 20, 21, 22, 23] },
];

export const stageOf = (list: number) => VOCAB_STAGES[list - 1];

/** The lesson after this one, across stages; null after the last lesson. */
export function nextLesson(list: number, lesson: number) {
  if (lesson < 3) return { list, lesson: lesson + 1 };
  if (list < 23) return { list: list + 1, lesson: 1 };
  return null;
}
