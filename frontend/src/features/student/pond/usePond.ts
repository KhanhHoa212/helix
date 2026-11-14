import { useCallback, useMemo, useRef, useState } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { normalizeApiError } from "@/shared/api/apiError";
import { pondApi } from "./pondApi";
import { planMeal, digestNibble, nutritionWeight } from "./pondFeeding";
import {
  DEFAULT_EQUIPMENT,
  MAX_FOOD_STACK,
  POND_RULES,
  PREVIEW_ITEMS,
  SETS,
  SPECIES,
  STAGE_MILESTONES,
  STREAK_MILESTONES,
  decorSlots,
  dailyDeals,
  dayNumber,
  foodEfficiencyPercent,
  cappedFoodGrowth,
  nextUpgrade,
  SPECIES_PROFILES,
  STAGE_ORDER,
  speciesProfile,
  priceItems,
} from "./pondCatalog";
import type {
  PondCoinEntry,
  PondLeaderboard,
  PondState,
  PondUpgradeOutcome,
  WearSlot,
} from "./pondTypes";

export type PondMode = "loading" | "live" | "preview";

/** Error codes the page explains in its own words. */
export type PondErrorCode =
  | "notEnoughCoins"
  | "owned"
  | "notOwned"
  | "alreadyAdopted"
  | "locked"
  | "decorFull"
  | "changed"
  | "upgradeRequired"
  | "upgradeWeight"
  | "upgradeMaterials"
  | "materialFull"
  | "foodFull"
  | "digestUnavailable"
  | "invalidQuantity"
  | "generic";

export class PondActionError extends Error {
  constructor(readonly reason: PondErrorCode) {
    super(reason);
  }
}

const CODE_MAP: Record<string, PondErrorCode> = {
  POND_NOT_ENOUGH_COINS: "notEnoughCoins",
  POND_ITEM_OWNED: "owned",
  POND_ITEM_NOT_OWNED: "notOwned",
  POND_ITEM_LOCKED: "locked",
  POND_DECOR_FULL: "decorFull",
  DOLPHIN_ALREADY_ADOPTED: "alreadyAdopted",
  DOLPHIN_POND_CHANGED: "changed",
  POND_UPGRADE_REQUIRED: "upgradeRequired",
  POND_DIGEST_UNAVAILABLE: "digestUnavailable",
  POND_UPGRADE_WEIGHT: "upgradeWeight",
  POND_UPGRADE_MATERIALS: "upgradeMaterials",
  POND_MATERIAL_FULL: "materialFull",
  POND_FOOD_FULL: "foodFull",
};

function toActionError(error: unknown): PondActionError {
  if (error instanceof PondActionError) return error;
  const apiError = normalizeApiError(error);
  return new PondActionError(CODE_MAP[apiError.code] ?? "generic");
}

export interface PondController {
  mode: PondMode;
  state: PondState | null;
  leaderboard: PondLeaderboard | null;
  adopt: (species: string, name: string) => Promise<void>;
  /** Returns the coins added by this claim. */
  claim: () => Promise<number>;
  /** Food goes to the locker; everything else is owned at once. */
  buy: (itemKey: string, quantity?: number) => Promise<void>;
  /** Takes one food from the locker and feeds it. */
  feed: (itemKey: string) => Promise<PondState>;
  digest: () => Promise<PondState>;
  equip: (slot: WearSlot, itemKey: string | null) => Promise<void>;
  upgrade: (
    requestId: string,
    expectedLevel: number,
  ) => Promise<PondUpgradeOutcome>;
  /** Preview only: adds coins so every shop item can be tried. */
  grantPreviewCoins: () => void;
}

const POND_KEY = ["student-pond"] as const;
const BOARD_KEY = ["student-pond", "leaderboard"] as const;
const LEDGER_KEY = ["student-pond", "ledger"] as const;

const emptyPreview = (): PondState => ({
  dolphin: null,
  species: [...SPECIES],
  items: PREVIEW_ITEMS.map((i) => ({ ...i })),
  recentEntries: [],
  rank: null,
  totalDolphins: 0,
  claimedRewards: [],
  decorSlots: 3,
  speciesProfiles: SPECIES_PROFILES,
});

/** Set, stage and streak bonuses not paid yet, mirroring the server. */
function collectionRewards(state: PondState, streak: number) {
  const d = state.dolphin;
  if (!d) return [];
  const owned = new Set(state.items.filter((i) => i.owned).map((i) => i.key));
  const stageIndex = STAGE_ORDER.indexOf(d.stage);
  const out: { key: string; type: string; amount: number; detail: string }[] =
    [];
  for (const set of SETS)
    if (set.items.every((k) => owned.has(k)))
      out.push({
        key: `set:${set.key}`,
        type: "set",
        amount: set.reward,
        detail: set.key,
      });
  for (const m of STAGE_MILESTONES)
    if (STAGE_ORDER.indexOf(m.stage) <= stageIndex)
      out.push({
        key: `milestone:stage:${m.stage}`,
        type: "milestone",
        amount: m.reward,
        detail: m.stage,
      });
  for (const m of STREAK_MILESTONES)
    if (m.days <= streak)
      out.push({
        key: `milestone:streak:${m.days}`,
        type: "milestone",
        amount: m.reward,
        detail: `streak:${m.days}`,
      });
  return out.filter((r) => !state.claimedRewards.includes(r.key));
}

const entry = (
  sourceType: string,
  amount: number,
  detail: string | null,
): PondCoinEntry => ({
  sourceType,
  amount,
  detail,
  createdAt: new Date().toISOString(),
});

export function usePond(): PondController {
  const previewOnly =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get("preview") === "1";
  const queryClient = useQueryClient();
  const pond = useQuery({
    queryKey: POND_KEY,
    queryFn: pondApi.getMine,
    retry: false,
    staleTime: 30_000,
    enabled: !previewOnly,
  });
  const live = !previewOnly && pond.isSuccess;
  const board = useQuery({
    queryKey: BOARD_KEY,
    queryFn: () => pondApi.leaderboard(20),
    enabled: live && Boolean(pond.data?.dolphin),
    retry: false,
  });

  const [preview, setPreview] = useState<PondState>(emptyPreview);
  const previewUpgrades = useRef(new Map<string, PondUpgradeOutcome>());
  const deals = useMemo(() => dailyDeals(dayNumber(new Date())), []);
  const mode: PondMode = previewOnly
    ? "preview"
    : pond.isPending
      ? "loading"
      : live
        ? "live"
        : "preview";

  const applyLive = useCallback(
    (next: PondState) => {
      queryClient.setQueryData(POND_KEY, next);
      void queryClient.invalidateQueries({ queryKey: BOARD_KEY });
      void queryClient.invalidateQueries({ queryKey: LEDGER_KEY });
    },
    [queryClient],
  );

  const run = useCallback(
    async (action: () => Promise<PondState>) => {
      try {
        const next = await action();
        applyLive(next);
        return next;
      } catch (error) {
        throw toActionError(error);
      }
    },
    [applyLive],
  );

  const adopt = useCallback(
    async (species: string, name: string) => {
      if (mode === "live") {
        await run(() => pondApi.adopt(species, name));
        return;
      }
      setPreview((s) => ({
        ...s,
        dolphin: {
          id: 1,
          name,
          species,
          weightGrams: POND_RULES.startWeightGrams,
          stage: "baby",
          growthLevel: 1,
          growthPercent: 100,
          storedNutritionGrams: 0,
          feedingCycle: 0,
          dietHistory: "",
          upgradeAttempts: 0,
          coinBalance: 0,
          coinsEarnedTotal: 0,
          checkInStreak: 0,
          checkedInToday: false,
          adoptedAt: new Date().toISOString(),
          equipment: { ...DEFAULT_EQUIPMENT },
          hungry: true,
          dailyBurnGrams: 0,
          foodEfficiencyPercent: foodEfficiencyPercent(
            POND_RULES.startWeightGrams,
          ),
        },
        rank: 1,
        totalDolphins: 1,
      }));
    },
    [mode, run],
  );

  const claim = useCallback(async () => {
    if (mode === "live") {
      try {
        const result = await pondApi.claim();
        applyLive(result.state);
        return result.totalAdded;
      } catch (error) {
        throw toActionError(error);
      }
    }
    const d = preview.dolphin;
    if (!d) return 0;
    const streak = d.checkedInToday ? d.checkInStreak : d.checkInStreak + 1;
    const checkIn = d.checkedInToday
      ? 0
      : POND_RULES.checkInBase +
        Math.min(streak - 1, POND_RULES.checkInStreakCap) *
          POND_RULES.checkInStreakStep;
    const bonuses = collectionRewards(preview, streak);
    const amount = checkIn + bonuses.reduce((sum, r) => sum + r.amount, 0);
    if (amount === 0) return 0;
    setPreview((s) =>
      s.dolphin
        ? {
            ...s,
            dolphin: {
              ...s.dolphin,
              coinBalance: s.dolphin.coinBalance + amount,
              coinsEarnedTotal: s.dolphin.coinsEarnedTotal + amount,
              checkInStreak: streak,
              checkedInToday: true,
            },
            claimedRewards: [...s.claimedRewards, ...bonuses.map((r) => r.key)],
            recentEntries: [
              ...bonuses.map((r) => entry(r.type, r.amount, r.detail)),
              ...(checkIn ? [entry("checkin", checkIn, String(streak))] : []),
              ...s.recentEntries,
            ],
          }
        : s,
    );
    return amount;
  }, [mode, preview, applyLive]);

  const buy = useCallback(
    async (itemKey: string, quantity = 1) => {
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999)
        throw new PondActionError("invalidQuantity");
      if (mode === "live") {
        await run(() => pondApi.buy(itemKey, quantity));
        return;
      }
      const d = preview.dolphin;
      const item = d
        ? priceItems(
            preview.items,
            d.weightGrams,
            deals,
            d.stage,
            d.species,
          ).find((i) => i.key === itemKey)
        : undefined;
      if (!item || !d) throw new PondActionError("generic");
      if (
        quantity !== 1 &&
        item.category !== "material" &&
        item.category !== "food"
      )
        throw new PondActionError("invalidQuantity");
      if (item.owned) throw new PondActionError("owned");
      if (item.locked) throw new PondActionError("locked");
      if (
        item.category === "food" &&
        (item.quantity ?? 0) + quantity > MAX_FOOD_STACK
      )
        throw new PondActionError("foodFull");
      if (item.category === "material" && (item.quantity ?? 0) + quantity > 999)
        throw new PondActionError("materialFull");
      const totalPrice = item.price * quantity;
      if (d.coinBalance < totalPrice)
        throw new PondActionError("notEnoughCoins");
      setPreview((s) => {
        if (!s.dolphin) return s;
        const stacks = item.category === "food" || item.category === "material";
        return {
          ...s,
          decorSlots: decorSlots(s.dolphin.stage),
          dolphin: {
            ...s.dolphin,
            coinBalance: s.dolphin.coinBalance - totalPrice,
          },
          items: s.items.map((i) =>
            i.key === itemKey
              ? { ...i, owned: !stacks, quantity: (i.quantity ?? 0) + quantity }
              : i,
          ),
          recentEntries: [
            entry("purchase", -totalPrice, itemKey),
            ...s.recentEntries,
          ],
        };
      });
    },
    [mode, run, preview.items, preview.dolphin, deals],
  );

  const feed = useCallback(
    async (itemKey: string) => {
      if (mode === "live") return run(() => pondApi.feed(itemKey));
      const d = preview.dolphin;
      const stock = preview.items.find((i) => i.key === itemKey);
      if (!d || !stock || stock.category !== "food" || !(stock.quantity ?? 0))
        throw new PondActionError("notOwned");
      if (
        cappedFoodGrowth(stock.growthGrams, nutritionWeight(d), d.stage) === 0
      )
        throw new PondActionError("upgradeRequired");
      const priced = priceItems(
        preview.items,
        d.weightGrams,
        deals,
        d.stage,
        d.species,
      ).find((i) => i.key === itemKey)!;
      const dolphin = planMeal(d, priced);
      const items = preview.items.map((i) =>
        i.key === itemKey
          ? { ...i, quantity: Math.max(0, (i.quantity ?? 0) - 1) }
          : i,
      );
      setPreview((s) => ({ ...s, dolphin, items }));
      return { ...preview, dolphin, items };
    },
    [mode, run, preview, deals],
  );

  const digest = useCallback(async () => {
    if (mode === "live") return run(() => pondApi.digest());
    const dolphin = preview.dolphin;
    if (
      !dolphin ||
      speciesProfile(dolphin.species).growthStyle !== "nibble" ||
      !(dolphin.storedNutritionGrams ?? 0)
    )
      throw new PondActionError("digestUnavailable");
    const next = digestNibble(dolphin);
    setPreview((s) => ({ ...s, dolphin: next }));
    return { ...preview, dolphin: next };
  }, [mode, run, preview]);

  const equip = useCallback(
    async (slot: WearSlot, itemKey: string | null) => {
      if (mode === "live") {
        await run(() => pondApi.equip(slot, itemKey));
        return;
      }
      if (slot === "decor") {
        const d = preview.dolphin;
        if (!d) return;
        const placed = d.equipment.decor;
        if (
          itemKey &&
          !placed.includes(itemKey) &&
          placed.length >= decorSlots(d.stage)
        )
          throw new PondActionError("decorFull");
      }
      setPreview((s) => {
        if (!s.dolphin) return s;
        if (slot === "decor") {
          const placed = s.dolphin.equipment.decor;
          const decor = !itemKey
            ? []
            : placed.includes(itemKey)
              ? placed.filter((k) => k !== itemKey)
              : [...placed, itemKey];
          return {
            ...s,
            dolphin: {
              ...s.dolphin,
              equipment: { ...s.dolphin.equipment, decor },
            },
          };
        }
        const value =
          itemKey ??
          (slot === "skin" ? "ocean" : slot === "background" ? "lagoon" : null);
        return {
          ...s,
          dolphin: {
            ...s.dolphin,
            equipment: { ...s.dolphin.equipment, [slot]: value },
          },
        };
      });
    },
    [mode, run, preview.dolphin],
  );

  const upgrade = useCallback(
    async (requestId: string, expectedLevel: number) => {
      if (mode === "live") {
        try {
          const result = await pondApi.upgrade(requestId, expectedLevel);
          applyLive(result.state);
          return result.outcome;
        } catch (error) {
          throw toActionError(error);
        }
      }
      const previous = previewUpgrades.current.get(requestId);
      if (previous) return previous;
      const d = preview.dolphin;
      if (!d) throw new PondActionError("generic");
      const level = d.growthLevel ?? STAGE_ORDER.indexOf(d.stage) + 1;
      if (level !== expectedLevel) throw new PondActionError("changed");
      const rule = nextUpgrade(d.stage);
      if (!rule || d.weightGrams < rule.weightGrams)
        throw new PondActionError("upgradeWeight");
      if (
        rule.ingredients.some(
          (r) =>
            (preview.items.find((i) => i.key === r.itemKey)?.quantity ?? 0) <
            r.quantity,
        )
      )
        throw new PondActionError("upgradeMaterials");
      const outcome = {
        success:
          crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000 <
          rule.successPercent / 100,
        fromLevel: level,
        toLevel: level,
        successPercent: rule.successPercent,
      };
      if (outcome.success) outcome.toLevel++;
      previewUpgrades.current.set(requestId, outcome);
      setPreview((s) => ({
        ...s,
        dolphin: s.dolphin
          ? {
              ...s.dolphin,
              growthLevel: outcome.toLevel,
              stage: STAGE_ORDER[outcome.toLevel - 1],
              upgradeAttempts: (s.dolphin.upgradeAttempts ?? 0) + 1,
            }
          : null,
        decorSlots: decorSlots(STAGE_ORDER[outcome.toLevel - 1]),
        items: s.items.map((i) => ({
          ...i,
          quantity:
            (i.quantity ?? 0) -
            (rule.ingredients.find((r) => r.itemKey === i.key)?.quantity ?? 0),
        })),
        recentEntries: [
          entry("upgrade", 0, JSON.stringify(outcome)),
          ...s.recentEntries,
        ],
      }));
      return outcome;
    },
    [mode, applyLive, preview],
  );

  const grantPreviewCoins = useCallback(() => {
    setPreview((s) =>
      s.dolphin
        ? {
            ...s,
            dolphin: {
              ...s.dolphin,
              coinBalance: s.dolphin.coinBalance + 500,
              coinsEarnedTotal: s.dolphin.coinsEarnedTotal + 500,
            },
            recentEntries: [entry("preview", 500, null), ...s.recentEntries],
          }
        : s,
    );
  }, []);

  const state = useMemo(() => {
    if (mode === "live") return pond.data ?? null;
    if (mode !== "preview") return null;
    const dolphin = preview.dolphin;
    if (!dolphin) return preview;
    return {
      ...preview,
      nextUpgrade: nextUpgrade(dolphin.stage),
      items: priceItems(
        preview.items,
        dolphin.weightGrams,
        deals,
        dolphin.stage,
        dolphin.species,
      ).map((item) =>
        item.category === "food"
          ? {
              ...item,
              growthGrams: cappedFoodGrowth(
                item.growthGrams,
                nutritionWeight(dolphin),
                dolphin.stage,
              ),
            }
          : item,
      ),
    };
  }, [mode, pond.data, preview, deals]);

  const leaderboard = useMemo<PondLeaderboard | null>(() => {
    if (mode === "live") return board.data ?? null;
    const d = preview.dolphin;
    if (!d) return null;
    const me = {
      rank: 1,
      isMe: true,
      studentName: "",
      dolphinName: d.name,
      species: d.species,
      weightGrams: d.weightGrams,
      stage: d.stage,
      coinsEarnedTotal: d.coinsEarnedTotal,
      equipment: d.equipment,
      storedNutritionGrams: d.storedNutritionGrams ?? 0,
    };
    return { top: [me], me, totalDolphins: 1 };
  }, [mode, board.data, preview.dolphin]);

  return {
    mode,
    state,
    leaderboard,
    adopt,
    claim,
    buy,
    feed,
    digest,
    equip,
    upgrade,
    grantPreviewCoins,
  };
}

/**
 * One page of coin history. Live mode asks the server for the page, so a long
 * history never loads at once. Preview pages through the entries it keeps.
 */
export function usePondLedger(
  pond: PondController,
  page: number,
  pageSize: number,
) {
  const live = pond.mode === "live";
  const query = useQuery({
    queryKey: [...LEDGER_KEY, page, pageSize],
    queryFn: () => pondApi.ledger(page, pageSize),
    enabled: live && Boolean(pond.state?.dolphin),
    placeholderData: keepPreviousData,
    retry: false,
  });
  if (live) {
    const data = query.data;
    return {
      entries: data?.items ?? [],
      total: data?.total ?? 0,
      loading: query.isPending,
      failed: query.isError,
    };
  }
  const all = pond.state?.recentEntries ?? [];
  return {
    entries: all.slice((page - 1) * pageSize, page * pageSize),
    total: all.length,
    loading: false,
    failed: false,
  };
}
