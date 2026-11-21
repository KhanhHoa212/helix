import assert from "node:assert/strict";
import test from "node:test";
import {
  applyIntent,
  applyIntents,
} from "../src/features/student/pond/pondOptimistic.ts";

const item = (key, category, price, extra = {}) => ({
  key,
  category,
  price,
  rarity: "common",
  growthGrams: 0,
  owned: false,
  originalPrice: price,
  deal: false,
  requiredStage: null,
  locked: false,
  quantity: 0,
  ...extra,
});
const state = (coins = 100) => ({
  dolphin: {
    id: 1,
    name: "Phin",
    species: "bottlenose",
    weightGrams: 5000,
    stage: "baby",
    coinBalance: coins,
    coinsEarnedTotal: 0,
    checkInStreak: 1,
    checkedInToday: true,
    adoptedAt: "2026-11-21T00:00:00Z",
    hungry: false,
    dailyBurnGrams: 150,
    foodEfficiencyPercent: 90,
    equipment: {
      hat: null,
      glasses: null,
      neck: null,
      back: null,
      skin: "ocean",
      background: "lagoon",
      effect: null,
      decor: ["shell"],
    },
  },
  species: ["bottlenose"],
  items: [
    item("shrimp", "food", 5, { quantity: 2, growthGrams: 40 }),
    item("pearl", "material", 30, { quantity: 0 }),
    item("crown", "hat", 60),
    item("comet", "skin", 500),
    item("starfish", "decor", 20, { owned: true, quantity: 1 }),
    item("shell", "decor", 0, { owned: true, quantity: 1 }),
    item("halo", "hat", 10, { locked: true }),
    item("cap", "hat", 10, { owned: true, quantity: 1 }),
  ],
  recentEntries: [],
  rank: 1,
  totalDolphins: 1,
  claimedRewards: [],
  decorSlots: 3,
});
const find = (s, key) => s.items.find((i) => i.key === key);

test("Buy_Food_AddsStockAndSpendsCoins", () => {
  const next = applyIntent(state(), {
    kind: "buy",
    itemKey: "shrimp",
    quantity: 3,
  });
  assert.equal(find(next, "shrimp").quantity, 5);
  assert.equal(next.dolphin.coinBalance, 85);
});

test("Buy_Material_Stacks", () => {
  const next = applyIntent(state(), {
    kind: "buy",
    itemKey: "pearl",
    quantity: 2,
  });
  assert.equal(find(next, "pearl").quantity, 2);
  assert.equal(next.dolphin.coinBalance, 40);
});

test("Buy_Wearable_MarksOwnedOnce", () => {
  const once = applyIntent(state(), {
    kind: "buy",
    itemKey: "crown",
    quantity: 1,
  });
  assert.equal(find(once, "crown").owned, true);
  assert.equal(once.dolphin.coinBalance, 40);
  const twice = applyIntent(once, {
    kind: "buy",
    itemKey: "crown",
    quantity: 1,
  });
  assert.equal(twice, once, "an owned wearable cannot be bought again");
});

test("Buy_WithoutEnoughCoins_OrLocked_ChangesNothing", () => {
  const base = state();
  assert.equal(
    applyIntent(base, { kind: "buy", itemKey: "comet", quantity: 1 }),
    base,
  );
  assert.equal(
    applyIntent(base, { kind: "buy", itemKey: "halo", quantity: 1 }),
    base,
  );
  assert.equal(
    applyIntent(base, { kind: "buy", itemKey: "missing", quantity: 1 }),
    base,
  );
  assert.equal(
    applyIntent(base, { kind: "buy", itemKey: "shrimp", quantity: 0 }),
    base,
  );
});

test("Equip_SingleSlot_WearsAndRemoves", () => {
  const worn = applyIntent(state(), {
    kind: "equip",
    slot: "hat",
    itemKey: "cap",
  });
  assert.equal(worn.dolphin.equipment.hat, "cap");
  const removed = applyIntent(worn, {
    kind: "equip",
    slot: "hat",
    itemKey: null,
  });
  assert.equal(removed.dolphin.equipment.hat, null);
});

test("Equip_RemovingSkinOrBackground_RestoresTheDefault", () => {
  const next = applyIntent(state(), {
    kind: "equip",
    slot: "skin",
    itemKey: null,
  });
  assert.equal(next.dolphin.equipment.skin, "ocean");
  assert.equal(
    applyIntent(state(), { kind: "equip", slot: "background", itemKey: null })
      .dolphin.equipment.background,
    "lagoon",
  );
});

test("Equip_Decor_TogglesAndClears", () => {
  const added = applyIntent(state(), {
    kind: "equip",
    slot: "decor",
    itemKey: "starfish",
  });
  assert.deepEqual(added.dolphin.equipment.decor, ["shell", "starfish"]);
  const removed = applyIntent(added, {
    kind: "equip",
    slot: "decor",
    itemKey: "shell",
  });
  assert.deepEqual(removed.dolphin.equipment.decor, ["starfish"]);
  assert.deepEqual(
    applyIntent(added, { kind: "equip", slot: "decor", itemKey: null }).dolphin
      .equipment.decor,
    [],
  );
});

test("Equip_UnownedOrLockedItem_ChangesNothing", () => {
  const base = state();
  assert.equal(
    applyIntent(base, { kind: "equip", slot: "hat", itemKey: "crown" }),
    base,
  );
  assert.equal(
    applyIntent(base, { kind: "equip", slot: "hat", itemKey: "halo" }),
    base,
  );
});

test("BuyThenWear_InOneQueue_ShowsTheNewOutfitAtOnce", () => {
  const next = applyIntents(state(), [
    { kind: "buy", itemKey: "crown", quantity: 1 },
    { kind: "equip", slot: "hat", itemKey: "crown" },
  ]);
  assert.equal(next.dolphin.equipment.hat, "crown");
  assert.equal(next.dolphin.coinBalance, 40);
});

test("Intents_NeverOverspend_WhenClickedRepeatedly", () => {
  const clicks = Array.from({ length: 30 }, () => ({
    kind: "buy",
    itemKey: "shrimp",
    quantity: 1,
  }));
  const next = applyIntents(state(100), clicks);
  assert.equal(next.dolphin.coinBalance, 0);
  assert.equal(
    find(next, "shrimp").quantity,
    22,
    "only 20 of the 30 clicks were affordable",
  );
});

test("Intents_DoNotMutateTheServerSnapshot", () => {
  const base = state();
  const copy = JSON.stringify(base);
  applyIntents(base, [
    { kind: "buy", itemKey: "crown", quantity: 1 },
    { kind: "equip", slot: "hat", itemKey: "crown" },
    { kind: "equip", slot: "decor", itemKey: "starfish" },
  ]);
  assert.equal(JSON.stringify(base), copy);
});
