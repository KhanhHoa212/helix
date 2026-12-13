export type PondCategory =
  | "hat"
  | "glasses"
  | "neck"
  | "back"
  | "skin"
  | "background"
  | "effect"
  | "decor"
  | "material"
  | "food";

export type PondRarity = "common" | "rare" | "epic" | "legendary" | "mythic";
export type PondStage = "baby" | "juvenile" | "adult" | "legend" | "ancient";
export type WearSlot = Exclude<PondCategory, "food" | "material">;
/** Slots that hold a single item. */
export type SingleSlot = Exclude<WearSlot, "decor">;

export interface PondEquipment {
  hat: string | null;
  glasses: string | null;
  neck: string | null;
  back: string | null;
  skin: string;
  background: string;
  effect: string | null;
  /** Decorations and companions in the pond, in placement order. */
  decor: string[];
}

export interface PondDolphin {
  id: number;
  name: string;
  species: string;
  weightGrams: number;
  stage: PondStage;
  coinBalance: number;
  coinsEarnedTotal: number;
  /** The current study streak, the same number the overview and the Hub show. */
  checkInStreak: number;
  /** Whether today is already a study day. */
  checkedInToday: boolean;
  adoptedAt: string;
  updatedAt?: string;
  equipment: PondEquipment;
  hungry: boolean;
  fedToday?: boolean;
  dailyBurnGrams: number;
  foodEfficiencyPercent: number;
  growthLevel?: number;
  /** Compatibility field for earlier API responses. New feeding uses growthStyle. */
  growthPercent?: number;
  upgradeAttempts?: number;
  storedNutritionGrams?: number;
  feedingCycle?: number;
  dietHistory?: string;
}

export interface PondItem {
  key: string;
  category: PondCategory;
  price: number;
  rarity: PondRarity;
  /** Food nutrition after efficiency and weight cap. Species determine its growth rhythm. */
  growthGrams: number;
  owned: boolean;
  originalPrice: number;
  deal: boolean;
  requiredStage: PondStage | null;
  locked: boolean;
  quantity?: number;
  requiredSpecies?: string | null;
}

export interface PondSpeciesProfile {
  key: string;
  growthStyle: "balanced" | "variety" | "rhythm" | "combo" | "nibble" | "feast";
  signatureSkin: string;
  signatureAccessory: string;
}

export interface PondUpgradeRule {
  targetLevel: number;
  weightGrams: number;
  successPercent: number;
  ingredients: { itemKey: string; quantity: number }[];
}

export interface PondUpgradeOutcome {
  success: boolean;
  fromLevel: number;
  toLevel: number;
  successPercent: number;
}

export interface PondUpgradeResult {
  outcome: PondUpgradeOutcome;
  state: PondState;
}

export interface PondCoinEntry {
  sourceType: string;
  amount: number;
  detail: string | null;
  createdAt: string;
}

/** One page of coin history, newest first. */
export interface PondLedgerPage {
  items: PondCoinEntry[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PondState {
  dolphin: PondDolphin | null;
  species: string[];
  items: PondItem[];
  recentEntries: PondCoinEntry[];
  rank: number | null;
  totalDolphins: number;
  /** Set and milestone bonuses already paid, by source key. */
  claimedRewards: string[];
  decorSlots: number;
  nextUpgrade?: PondUpgradeRule | null;
  speciesProfiles?: PondSpeciesProfile[];
  pendingLoginCoins?: number;
}

export interface PondLoginResult {
  newLoginCoins: number;
  creditedCoins: number;
  pendingCoins: number;
  coinBalance: number | null;
  /** Current study streak (the one the whole app shows) and its day (1 to 7) in the streak week. */
  streak: number;
  streakDay: number;
  /** Whether today is a study day yet; the page keeps asking until it is. */
  studiedToday: boolean;
  /** A-rank skin the weekly chest just gave, or coins instead once all are owned. */
  chestSkin: string | null;
  chestCoins: number;
}

export interface PondClaimResult {
  added: PondCoinEntry[];
  totalAdded: number;
  state: PondState;
}

export interface PondLeaderboardEntry {
  rank: number;
  isMe: boolean;
  studentName: string;
  dolphinName: string;
  species: string;
  weightGrams: number;
  stage: PondStage;
  coinsEarnedTotal: number;
  equipment: PondEquipment;
  storedNutritionGrams?: number;
}

export interface PondLeaderboard {
  top: PondLeaderboardEntry[];
  me: PondLeaderboardEntry | null;
  totalDolphins: number;
}
