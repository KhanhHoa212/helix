import assert from "node:assert/strict";
import test from "node:test";
import {
  cappedFoodGrowth,
  decorSlots,
  dailyDeals,
  nextUpgrade,
  PREVIEW_ITEMS,
  priceItems,
  SPECIES_PROFILES,
  STAGE_ORDER,
  stageProgress,
  UPGRADES,
} from "../src/features/student/pond/pondCatalog.ts";

test("four breakthroughs use the confirmed weights and odds", () => {
  assert.deepEqual(
    UPGRADES.map((r) => [r.weightGrams, r.successPercent]),
    [
      [20000, 50],
      [60000, 35],
      [150000, 15],
      [220000, 3],
    ],
  );
  assert.equal(nextUpgrade("ancient"), null);
  for (const [index, rule] of UPGRADES.entries())
    assert.equal(nextUpgrade(STAGE_ORDER[index]), rule);
});

test("feeding stops exactly at each cap and keeps the stored stage", () => {
  for (const [index, rule] of UPGRADES.entries()) {
    const stage = STAGE_ORDER[index];
    assert.equal(cappedFoodGrowth(5500, rule.weightGrams - 1, stage), 1);
    assert.equal(cappedFoodGrowth(5500, rule.weightGrams, stage), 0);
    assert.equal(stageProgress(rule.weightGrams, stage).ratio, 1);
    assert.equal(
      stageProgress(rule.weightGrams, stage).nextGrams,
      rule.weightGrams,
    );
  }
});

test("species have different feeding styles and exclusive skins and accessories", () => {
  assert.equal(new Set(SPECIES_PROFILES.map((p) => p.growthStyle)).size, 6);
  for (const p of SPECIES_PROFILES) {
    for (const key of [p.signatureSkin, p.signatureAccessory]) {
      const own = priceItems(
        PREVIEW_ITEMS,
        5000,
        new Set(),
        "baby",
        p.key,
      ).find((i) => i.key === key);
      const other = priceItems(
        PREVIEW_ITEMS,
        5000,
        new Set(),
        "baby",
        "other",
      ).find((i) => i.key === key);
      assert.equal(own.locked, false);
      assert.equal(other.locked, true);
    }
  }
});

test("unlocked level controls cosmetics and pond capacity even after weight loss", () => {
  const items = priceItems(PREVIEW_ITEMS, 5000, new Set(), "ancient", "orca");
  assert.equal(items.find((i) => i.key === "crown").locked, false);
  assert.equal(decorSlots("ancient"), decorSlots("baby"));
});

// Discount removal also applies to stale preview/catalogue inputs.
test("shop always uses full catalogue prices and offers no daily discounts", () => {
  assert.equal(dailyDeals(100).size, 0);
  const stale = new Set(PREVIEW_ITEMS.map((item) => item.key));
  for (const item of priceItems(PREVIEW_ITEMS, 5000, stale)) {
    assert.equal(item.price, item.originalPrice);
    assert.equal(item.deal, false);
  }
});
