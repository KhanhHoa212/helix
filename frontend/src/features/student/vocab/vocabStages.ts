/**
 * The 23 TOEIC lists become stages of one ocean journey. Names live in the
 * locale files under vocab.stages.{n}; each stage has a real photo
 * (Unsplash License, free to use) served from /vocab/stages/NN.webp.
 */
export type VocabTier = "shallow" | "reef" | "deep";

export type VocabStage = {
  list: number;
  tier: VocabTier;
  /** Local, optimised copy of the stage photo. */
  image: string;
  /** Unsplash image id (images.unsplash.com/<id>), kept for attribution. */
  credit: string;
};

/** Unsplash image ids per stage, in list order. */
const PHOTO_CREDITS = [
  "photo-1708649290066-5f617003b93f", // 1 colourful coral reef
  "photo-1581062972297-d75ef635df5b", // 2 red and white lighthouse
  "photo-1783340981006-3b23dff65f55", // 3 clear shallow water with light patterns
  "photo-1628594052215-5a58da8d82aa", // 4 seashell on sand
  "photo-1437622368342-7a3d73a34c8f", // 5 sea turtle
  "photo-1745909835285-60fbf48fcf26", // 6 kelp forest in sunlight
  "photo-1490365728022-deae76380607", // 7 starfish
  "photo-1570527243923-5847e9d30baf", // 8 lagoon from above
  "photo-1495012379376-194a416fcc5f", // 9 jellyfish
  "photo-1523585895729-a4bb980d5c14", // 10 seahorse
  "photo-1561625116-df74735458a5", // 11 sunken ship
  "photo-1549132734-353aad5e228c", // 12 ray
  "photo-1698472505070-6d3b90afb530", // 13 humpback whale
  "photo-1544552866-d3ed42536cfd", // 14 clownfish in anemone
  "photo-1628944681206-2ee8d63b0a6b", // 15 octopus
  "photo-1546026423-cc4642628d2b", // 16 coral
  "photo-1566342088293-38debd381c63", // 17 moonlight on the sea
  "photo-1594814532732-37c265b0dd3c", // 18 bioluminescent waves
  "photo-1475598322381-f1b499717dda", // 19 lava meeting the ocean
  "photo-1543470388-80a8f5281639", // 20 iceberg
  "photo-1747762658850-8a9e36aceb9d", // 21 diver in deep blue
  "photo-1789110002644-7493c7962db5", // 22 ancient amphorae on the seabed
  "photo-1507525428034-b723cf961d3e", // 23 sea at golden hour
];

export function tierOf(list: number): VocabTier {
  if (list <= 8) return "shallow";
  if (list <= 16) return "reef";
  return "deep";
}

export const VOCAB_STAGES: VocabStage[] = PHOTO_CREDITS.map((credit, i) => ({
  list: i + 1,
  tier: tierOf(i + 1),
  image: `/vocab/stages/${String(i + 1).padStart(2, "0")}.webp`,
  credit,
}));

export const VOCAB_TIERS: { tier: VocabTier; lists: number[] }[] = [
  { tier: "shallow", lists: [1, 2, 3, 4, 5, 6, 7, 8] },
  { tier: "reef", lists: [9, 10, 11, 12, 13, 14, 15, 16] },
  { tier: "deep", lists: [17, 18, 19, 20, 21, 22, 23] },
];

export const stageOf = (list: number) => VOCAB_STAGES[list - 1];

/**
 * One calm overlay for every photo: readable white text, and the brand navy
 * underneath so a slow or missing photo still looks finished.
 */
export function stageBackground(stage: VocabStage) {
  return {
    backgroundImage: `linear-gradient(180deg, rgba(8,46,79,.05) 0%, rgba(8,46,79,.35) 45%, rgba(8,46,79,.82) 100%), url("${stage.image}")`,
    backgroundColor: "#0c4a7a",
    backgroundSize: "cover",
    backgroundPosition: "center",
  } as const;
}

/** The lesson after this one, across stages; null after the last lesson. */
export function nextLesson(list: number, lesson: number) {
  if (lesson < 3) return { list, lesson: lesson + 1 };
  if (list < 23) return { list: list + 1, lesson: 1 };
  return null;
}
