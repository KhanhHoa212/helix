import type {
  PondCategory,
  PondEquipment,
  PondItem,
  PondRarity,
  PondStage,
  PondSpeciesProfile,
  PondUpgradeRule,
} from "./pondTypes";

/** Mirrors PondCatalog on the server. The server is the source of truth; these
 * numbers explain the rules on screen; the browser never awards coins. */
export const POND_RULES = {
  startWeightGrams: 5_000,
  maxWeightGrams: 2_147_483_647,
  /** Coins for day 1 to 7 of the repeating login streak week; day 7 also opens the weekly chest. */
  checkInWeek: [15, 20, 25, 30, 35, 40, 50],
  /** Paid by the weekly chest once every A-rank chest skin is owned. */
  weeklyChestFallbackCoins: 100,
  practiceCompletion: 50,
  practicePerTurn: 10,
  practiceMinimumTurns: 3,
  /** Gentle upkeep: share of gained weight lost on a visit day without a meal / a day away. */
  unfedDayPercent: 1,
  absentDayPercent: 2,
  halfEfficiencyGrams: 40_000,
  dealCount: 3,
  dealPercentOff: 30,
} as const;

export const SPECIES = [
  "bottlenose",
  "irrawaddy",
  "pink",
  "spinner",
  "hector",
  "orca",
] as const;

export const STAGES: { stage: PondStage; fromGrams: number }[] = [
  { stage: "baby", fromGrams: 0 },
  { stage: "juvenile", fromGrams: 20_000 },
  { stage: "adult", fromGrams: 60_000 },
  { stage: "legend", fromGrams: 150_000 },
  { stage: "ancient", fromGrams: 220_000 },
];

export const STAGE_ORDER: PondStage[] = [
  "baby",
  "juvenile",
  "adult",
  "legend",
  "ancient",
];

export const UPGRADES: PondUpgradeRule[] = [
  {
    targetLevel: 2,
    weightGrams: 20_000,
    successPercent: 50,
    ingredients: [{ itemKey: "sea_pearl", quantity: 3 }],
  },
  {
    targetLevel: 3,
    weightGrams: 60_000,
    successPercent: 35,
    ingredients: [
      { itemKey: "sea_pearl", quantity: 5 },
      { itemKey: "reef_crystal", quantity: 2 },
    ],
  },
  {
    targetLevel: 4,
    weightGrams: 150_000,
    successPercent: 15,
    ingredients: [
      { itemKey: "reef_crystal", quantity: 5 },
      { itemKey: "ocean_core", quantity: 2 },
    ],
  },
  {
    targetLevel: 5,
    weightGrams: 220_000,
    successPercent: 3,
    ingredients: [
      { itemKey: "sea_pearl", quantity: 10 },
      { itemKey: "reef_crystal", quantity: 10 },
      { itemKey: "ocean_core", quantity: 5 },
    ],
  },
];

export const SPECIES_PROFILES: PondSpeciesProfile[] = [
  {
    key: "bottlenose",
    growthStyle: "balanced",
    signatureSkin: "tidal_blue",
    signatureAccessory: "tidal_crest",
  },
  {
    key: "irrawaddy",
    growthStyle: "variety",
    signatureSkin: "river_jade",
    signatureAccessory: "river_blossom",
  },
  {
    key: "pink",
    growthStyle: "rhythm",
    signatureSkin: "rose_quartz",
    signatureAccessory: "rose_crown",
  },
  {
    key: "spinner",
    growthStyle: "combo",
    signatureSkin: "comet_blue",
    signatureAccessory: "comet_crest",
  },
  {
    key: "hector",
    growthStyle: "nibble",
    signatureSkin: "silver_current",
    signatureAccessory: "silver_crest",
  },
  {
    key: "orca",
    growthStyle: "feast",
    signatureSkin: "polar_night",
    signatureAccessory: "polar_crown",
  },
];

export const speciesProfile = (species: string) =>
  SPECIES_PROFILES.find((p) => p.key === species) ?? SPECIES_PROFILES[0];
export const nextUpgrade = (stage: PondStage) =>
  UPGRADES.find((r) => r.targetLevel === STAGE_ORDER.indexOf(stage) + 2) ??
  null;
export const cappedFoodGrowth = (
  baseGrams: number,
  weight: number,
  stage: PondStage,
) =>
  Math.min(
    foodGrowth(baseGrams, weight),
    Math.max(
      0,
      (nextUpgrade(stage)?.weightGrams ?? POND_RULES.maxWeightGrams) - weight,
    ),
  );

export function stageFor(weightGrams: number): PondStage {
  let current: PondStage = "baby";
  for (const s of STAGES) if (weightGrams >= s.fromGrams) current = s.stage;
  return current;
}

export const meetsStage = (weightGrams: number, required: PondStage | null) =>
  !required ||
  STAGE_ORDER.indexOf(stageFor(weightGrams)) >= STAGE_ORDER.indexOf(required);

/** Progress toward the next stage, 0..1, and that stage's threshold. */
export function stageProgress(
  weightGrams: number,
  stage = stageFor(weightGrams),
) {
  const index = STAGES.findIndex((s) => s.stage === stage);
  const next = STAGES[index + 1];
  if (!next) return { ratio: 1, nextGrams: null as number | null };
  const from = STAGES[index].fromGrams;
  return {
    ratio: Math.max(
      0,
      Math.min(1, (weightGrams - from) / (next.fromGrams - from)),
    ),
    nextGrams: next.fromGrams,
  };
}

/** Width in the pond for each stage; a dolphin grows smoothly between them. */
const STAGE_WIDTH: Record<PondStage, number> = {
  baby: 120,
  juvenile: 165,
  adult: 215,
  legend: 265,
  ancient: 300,
};

export function swimWidth(weightGrams: number) {
  const stage = stageFor(weightGrams);
  const index = STAGE_ORDER.indexOf(stage);
  const next = STAGE_ORDER[index + 1];
  if (!next)
    return STAGE_WIDTH.ancient + Math.min(20, (weightGrams - 220_000) / 10_000);
  const { ratio } = stageProgress(weightGrams);
  return STAGE_WIDTH[stage] + (STAGE_WIDTH[next] - STAGE_WIDTH[stage]) * ratio;
}

export const foodGrowth = (baseGrams: number, weightGrams: number) =>
  Math.round(
    (baseGrams * POND_RULES.halfEfficiencyGrams) /
      (POND_RULES.halfEfficiencyGrams + weightGrams),
  );

export const foodEfficiencyPercent = (weightGrams: number) =>
  Math.round(
    (100 * POND_RULES.halfEfficiencyGrams) /
      (POND_RULES.halfEfficiencyGrams + weightGrams),
  );

/** Grams lost by tomorrow if nothing more happens today: none once the dolphin has eaten. */
export const dailyBurnGrams = (weightGrams: number, fedToday = false) =>
  fedToday
    ? 0
    : Math.round(
        (Math.max(weightGrams - POND_RULES.startWeightGrams, 0) *
          POND_RULES.unfedDayPercent) /
          100,
      );

export const formatKg = (grams: number) =>
  (grams / 1000).toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

export const RARITY_ORDER: PondRarity[] = [
  "common",
  "rare",
  "epic",
  "legendary",
  "mythic",
];

export const CATEGORY_ORDER: PondCategory[] = [
  "food",
  "material",
  "skin",
  "hat",
  "glasses",
  "neck",
  "back",
  "effect",
  "decor",
  "background",
];

const item = (
  key: string,
  category: PondCategory,
  price: number,
  rarity: PondRarity,
  growthGrams = 0,
  requiredStage: PondStage | null = null,
  requiredSpecies: string | null = null,
): PondItem => ({
  key,
  category,
  price,
  rarity,
  growthGrams,
  owned: price === 0 && category !== "food",
  originalPrice: price,
  deal: false,
  requiredStage,
  locked: false,
  quantity: price === 0 ? 1 : 0,
  requiredSpecies,
});

/** Same list as the server catalog, for the preview only. */
export const PREVIEW_ITEMS: PondItem[] = [
  item("sailor_cap", "hat", 80, "common"),
  item("beanie", "hat", 90, "common"),
  item("straw_hat", "hat", 100, "common"),
  item("bunny_ears", "hat", 180, "rare"),
  item("chef_hat", "hat", 200, "rare"),
  item("flower_crown", "hat", 220, "rare"),
  item("grad_cap", "hat", 260, "rare"),
  item("viking_helmet", "hat", 380, "epic", 0, "juvenile"),
  item("wizard_hat", "hat", 420, "epic", 0, "juvenile"),
  item("crown", "hat", 1_200, "legendary", 0, "legend"),
  item("round_glasses", "glasses", 70, "common"),
  item("swim_goggles", "glasses", 90, "common"),
  item("sunglasses", "glasses", 160, "rare"),
  item("heart_glasses", "glasses", 200, "rare"),
  item("star_glasses", "glasses", 320, "epic", 0, "juvenile"),
  item("monocle", "glasses", 360, "epic", 0, "juvenile"),
  item("bow_tie", "neck", 70, "common"),
  item("bandana", "neck", 80, "common"),
  item("scarf", "neck", 100, "common"),
  item("medal", "neck", 340, "epic", 0, "juvenile"),
  item("pearl_necklace", "neck", 800, "legendary", 0, "adult"),
  item("float_ring", "back", 120, "common"),
  item("backpack", "back", 200, "rare"),
  item("life_vest", "back", 220, "rare"),
  item("hero_cape", "back", 420, "epic", 0, "juvenile"),
  item("angel_wings", "back", 900, "legendary", 0, "adult"),
  item("rocket", "back", 1_000, "legendary", 0, "adult"),
  item("ocean", "skin", 0, "common"),
  item("sunset", "skin", 250, "rare"),
  item("mint", "skin", 250, "rare"),
  item("lavender", "skin", 250, "rare"),
  item("ice_crystal", "skin", 600, "epic", 0, "juvenile"),
  item("lava", "skin", 600, "epic", 0, "juvenile"),
  item("golden", "skin", 1_200, "legendary", 0, "adult"),
  item("galaxy", "skin", 1_300, "legendary", 0, "adult"),
  item("lotus", "skin", 1_300, "legendary", 0, "adult"),
  item("mecha", "skin", 1_400, "legendary", 0, "adult"),
  item("thunder_god", "skin", 2_400, "mythic", 0, "adult"),
  item("dragon_king", "skin", 2_600, "mythic", 0, "adult"),
  item("lagoon", "background", 0, "common"),
  item("coral_reef", "background", 200, "rare"),
  item("sunset_beach", "background", 220, "rare"),
  item("deep_sea", "background", 240, "rare"),
  item("arctic", "background", 340, "epic", 0, "juvenile"),
  item("ha_long_bay", "background", 380, "epic", 0, "juvenile"),
  item("aurora", "background", 900, "legendary", 0, "adult"),
  item("bubble_trail", "effect", 150, "common"),
  item("heart_trail", "effect", 280, "rare"),
  item("star_trail", "effect", 420, "epic", 0, "juvenile"),
  item("lotus_trail", "effect", 480, "epic", 0, "juvenile"),
  item("rainbow_trail", "effect", 1_100, "legendary", 0, "adult"),
  item("seagrass", "decor", 60, "common"),
  item("bubble_stone", "decor", 80, "common"),
  item("crab", "decor", 120, "common"),
  item("kelp", "decor", 140, "rare"),
  item("red_coral", "decor", 160, "rare"),
  item("anemone", "decor", 180, "rare"),
  item("stone_arch", "decor", 200, "rare"),
  item("clownfish", "decor", 220, "rare"),
  item("seahorse", "decor", 240, "rare"),
  item("giant_clam", "decor", 320, "epic", 0, "juvenile"),
  item("treasure_chest", "decor", 380, "epic", 0, "juvenile"),
  item("jellyfish", "decor", 420, "epic", 0, "juvenile"),
  item("castle", "decor", 420, "epic", 0, "juvenile"),
  item("sea_turtle", "decor", 480, "epic", 0, "juvenile"),
  item("octopus", "decor", 850, "legendary", 0, "adult"),
  item("sunken_ship", "decor", 900, "legendary", 0, "adult"),
  item("manta_ray", "decor", 2_200, "mythic", 0, "adult"),
  item("fish_snack", "food", 10, "common", 500),
  item("shrimp", "food", 25, "common", 1_300),
  item("squid", "food", 45, "rare", 2_500),
  item("golden_fish", "food", 90, "epic", 5_500),
  item("sea_pearl", "material", 35, "common"),
  item("reef_crystal", "material", 80, "rare"),
  item("ocean_core", "material", 180, "epic"),
  ...SPECIES_PROFILES.flatMap((p) => [
    item(p.signatureSkin, "skin", 350, "rare", 0, null, p.key),
    item(p.signatureAccessory, "hat", 180, "rare", 0, null, p.key),
  ]),
];

/** Days since 0001-01-01, the same count as .NET DateOnly.DayNumber. */
export function dayNumber(date: Date) {
  const vietnam = new Date(date.getTime() + 7 * 3_600_000);
  return (
    Math.floor(
      Date.UTC(
        vietnam.getUTCFullYear(),
        vietnam.getUTCMonth(),
        vietnam.getUTCDate(),
      ) / 86_400_000,
    ) + 719_162
  );
}

/** Same picks as the server's DailyDeals, for the preview. */
export function dailyDeals(day: number) {
  const eligible = PREVIEW_ITEMS.filter(
    (i) =>
      i.originalPrice > 0 &&
      i.category !== "food" &&
      i.category !== "material" &&
      !i.requiredSpecies,
  );
  const picked = new Set<string>();
  for (let k = 0; picked.size < POND_RULES.dealCount; k++)
    picked.add(eligible[(day * 7_919 + k * 104_729) % eligible.length].key);
  return picked;
}

/** Applies today's deals, stage locks and food growth for one dolphin. */
export function priceItems(
  items: PondItem[],
  weightGrams: number,
  deals: Set<string>,
  stage: PondStage = stageFor(weightGrams),
  species?: string,
): PondItem[] {
  return items.map((i) => {
    const deal = deals.has(i.key);
    return {
      ...i,
      deal,
      price: deal
        ? Math.floor(
            (i.originalPrice * (100 - POND_RULES.dealPercentOff)) / 100,
          )
        : i.originalPrice,
      locked: Boolean(
        (i.requiredStage &&
          STAGE_ORDER.indexOf(stage) < STAGE_ORDER.indexOf(i.requiredStage)) ||
          (i.requiredSpecies && i.requiredSpecies !== species),
      ),
    };
  });
}

export const DEFAULT_EQUIPMENT: PondEquipment = {
  hat: null,
  glasses: null,
  neck: null,
  back: null,
  skin: "ocean",
  background: "lagoon",
  effect: null,
  decor: [],
};

/** Game-style grade shown for each rarity. */
export const GRADE: Record<PondRarity, string> = {
  common: "B",
  rare: "A",
  epic: "S",
  legendary: "SS",
  mythic: "SSS",
};

/** Every owned decoration may be placed at once, at any stage. */
export const decorSlots = (_stage: PondStage) =>
  PREVIEW_ITEMS.filter((item) => item.category === "decor").length;

/** Companions swim around; everything else stands on the sea floor. */
export const SWIMMERS = new Set([
  "crab",
  "clownfish",
  "seahorse",
  "sea_turtle",
  "jellyfish",
  "manta_ray",
]);

/** Same sets and bonuses as the server. */
export const SETS: { key: string; items: string[]; reward: number }[] = [
  {
    key: "little_sailor",
    items: ["sailor_cap", "float_ring", "life_vest"],
    reward: 150,
  },
  {
    key: "scholar",
    items: ["grad_cap", "round_glasses", "backpack"],
    reward: 200,
  },
  {
    key: "coral_garden",
    items: ["red_coral", "anemone", "clownfish"],
    reward: 250,
  },
  {
    key: "sea_wizard",
    items: ["wizard_hat", "star_glasses", "hero_cape"],
    reward: 400,
  },
  {
    key: "treasure_hunter",
    items: ["treasure_chest", "giant_clam", "sunken_ship"],
    reward: 600,
  },
  { key: "royal", items: ["crown", "pearl_necklace", "golden"], reward: 1_000 },
  {
    key: "deep_legends",
    items: ["octopus", "manta_ray", "jellyfish"],
    reward: 1_200,
  },
  { key: "mythic_pair", items: ["dragon_king", "thunder_god"], reward: 1_500 },
];

export const STAGE_MILESTONES: { stage: PondStage; reward: number }[] = [
  { stage: "juvenile", reward: 100 },
  { stage: "adult", reward: 300 },
  { stage: "legend", reward: 800 },
  { stage: "ancient", reward: 2_000 },
];

export const STREAK_MILESTONES: { days: number; reward: number }[] = [
  { days: 3, reward: 50 },
  { days: 7, reward: 150 },
  { days: 14, reward: 300 },
  { days: 30, reward: 800 },
];

/** Surface line of each background as a share of the pond height; 0 means fully underwater. */
export const SURFACE: Record<string, number> = {
  lagoon: 0.22,
  coral_reef: 0,
  sunset_beach: 0.26,
  deep_sea: 0,
  arctic: 0.2,
  ha_long_bay: 0.26,
  aurora: 0.26,
};

/** How many of one food the locker holds, mirroring the server. */
export const MAX_FOOD_STACK = 99;
