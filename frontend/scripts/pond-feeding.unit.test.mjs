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
const { planMeal, digestNibble, nutritionWeight } = module.exports;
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

test("every species receives exactly equal nutrition for the same feeding budget", () => {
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
    assert.equal(new Set(all.map(nutritionWeight)).size, 1);
    for (const d of all) assert.ok(nutritionWeight(d) <= 20000);
  }
  assert.ok(new Set(all.map((d) => d.weightGrams)).size > 1);
});

test("bottlenose grows each meal and Irrawaddy needs three distinct foods", () => {
  assert.equal(feed(dolphin("bottlenose"), "golden_fish").weightGrams, 9889);
  let d = dolphin("irrawaddy");
  for (const key of ["fish_snack", "fish_snack", "shrimp"]) d = feed(d, key);
  assert.equal(d.weightGrams, 5000);
  assert.equal(d.dietHistory, "fish_snack,shrimp");
  d = feed(d, "squid");
  assert.ok(d.weightGrams > 5000);
  assert.equal(d.storedNutritionGrams, 0);
});

test("pink grows on meal three and spinner releases food by alternating portions", () => {
  let pink = dolphin("pink");
  pink = feed(feed(pink, "shrimp"), "shrimp");
  assert.equal(pink.weightGrams, 5000);
  assert.equal(pink.feedingCycle, 2);
  pink = feed(pink, "shrimp");
  assert.ok(pink.weightGrams > 5000);
  assert.equal(pink.feedingCycle, 0);
  let spinner = feed(feed(dolphin("spinner"), "fish_snack"), "shrimp");
  assert.equal(spinner.weightGrams, 5000);
  spinner = feed(spinner, "squid");
  assert.ok(spinner.weightGrams > 5000);
  assert.equal(spinner.storedNutritionGrams, 0);
  assert.equal(feed(spinner, "golden_fish").weightGrams, spinner.weightGrams);
});

test("Hector eats purchased food in free small bites and orca grows in large bursts", () => {
  let hector = feed(dolphin("hector"), "golden_fish");
  assert.equal(hector.weightGrams, 5500);
  assert.equal(hector.storedNutritionGrams, 4389);
  while (hector.storedNutritionGrams > 0) hector = digestNibble(hector);
  assert.equal(hector.weightGrams, 9889);
  assert.equal(hector.coinBalance, 1000);
  let orca = feed(dolphin("orca"), "golden_fish");
  assert.equal(orca.weightGrams, 5000);
  assert.equal(orca.storedNutritionGrams, 4889);
  orca = feed(orca, "shrimp");
  assert.equal(orca.weightGrams, 10000);
  assert.ok(orca.storedNutritionGrams > 0 && orca.storedNutritionGrams < 5000);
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
