import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";
import * as catalog from "../src/features/student/pond/pondCatalog.ts";
import { SPECIES_ART } from "../src/features/student/pond/pondSpeciesArt.ts";

const source = await readFile(
  new URL("../src/features/student/pond/pondFeeding.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});
const module = { exports: {} };
vm.runInNewContext(compiled.outputText, {
  module,
  exports: module.exports,
  require: (name) => {
    assert.equal(name, "./pondCatalog");
    return catalog;
  },
});
const { planMeal, nutritionWeight } = module.exports;
const dolphin = (species) => ({
  species,
  stage: "baby",
  weightGrams: 5000,
  storedNutritionGrams: 0,
  feedingCycle: 0,
  dietHistory: "",
  coinBalance: 1000,
});
const food = (key) => catalog.PREVIEW_ITEMS.find((i) => i.key === key);
const feed = (d, key) => planMeal(d, food(key));

test("species have six distinct silhouettes and fins", () => {
  for (const part of ["front", "fin", "flipper", "mouth", "rear"])
    assert.equal(
      new Set(catalog.SPECIES.map((s) => SPECIES_ART[s][part])).size,
      6,
      part,
    );
  assert.ok(SPECIES_ART.orca.sy > SPECIES_ART.spinner.sy);
  assert.ok(SPECIES_ART.hector.sx < SPECIES_ART.bottlenose.sx);
});

test("every species gains the same weight straight away for the same meals", () => {
  let all = catalog.SPECIES.map(dolphin);
  for (const key of [
    "fish_snack",
    "shrimp",
    "squid",
    "shrimp",
    "golden_fish",
    "fish_snack",
  ]) {
    all = all.map((d) => feed(d, key));
    assert.equal(new Set(all.map((d) => d.weightGrams)).size, 1);
    for (const d of all) {
      assert.equal(d.storedNutritionGrams, 0);
      assert.ok(d.weightGrams <= 20000);
    }
  }
});

test("a meal adds its weight at once and old stored nutrition joins it", () => {
  assert.equal(feed(dolphin("bottlenose"), "golden_fish").weightGrams, 9889);
  const legacy = feed(
    { ...dolphin("orca"), storedNutritionGrams: 3000 },
    "golden_fish",
  );
  assert.equal(legacy.storedNutritionGrams, 0);
  assert.ok(legacy.weightGrams > 8000);
});

test("after a meal nothing is lost today", () => {
  const fed = feed({ ...dolphin("pink"), weightGrams: 15000 }, "shrimp");
  assert.equal(fed.dailyBurnGrams, 0);
  assert.equal(catalog.dailyBurnGrams(105000), 1000);
  assert.equal(catalog.dailyBurnGrams(105000, true), 0);
});

test("partial cycles cannot block a breakthrough and no nutrition is lost at a cap", () => {
  for (const species of catalog.SPECIES) {
    const d = feed({ ...dolphin(species), weightGrams: 19999 }, "golden_fish");
    assert.equal(nutritionWeight(d), 20000);
    assert.equal(d.weightGrams, 20000);
    assert.equal(d.stage, "baby");
    assert.equal(catalog.cappedFoodGrowth(5500, nutritionWeight(d), "baby"), 0);
  }
});
