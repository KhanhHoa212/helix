import type { PondDolphin, PondItem } from "./pondTypes";
import {
  cappedFoodGrowth,
  dailyBurnGrams,
  foodEfficiencyPercent,
  nextUpgrade,
  speciesProfile,
  POND_RULES,
  PREVIEW_ITEMS,
} from "./pondCatalog";

export const NIBBLE_GRAMS = 500;
export const FEAST_GRAMS = 5_000;
export const nutritionWeight = (dolphin: PondDolphin) =>
  dolphin.weightGrams + (dolphin.storedNutritionGrams ?? 0);

/** Mirrors the server's feeding policy. Nutrition value is equal across species. */
export function planMeal(dolphin: PondDolphin, food: PondItem) {
  const total = nutritionWeight(dolphin);
  const added = cappedFoodGrowth(food.growthGrams, total, dolphin.stage);
  const pool = (dolphin.storedNutritionGrams ?? 0) + added;
  let cycle = ((dolphin.feedingCycle ?? 0) + 1) % 3;
  let history = (dolphin.dietHistory ?? "").split(",").filter(Boolean);
  const style = speciesProfile(dolphin.species).growthStyle;
  let growth = 0;
  switch (style) {
    case "variety":
      if (!history.includes(food.key)) history.push(food.key);
      growth = history.length >= 3 ? pool : 0;
      if (growth > 0) history = [];
      break;
    case "rhythm":
      growth = cycle === 0 ? pool : 0;
      history = [];
      break;
    case "combo": {
      const previous = PREVIEW_ITEMS.find(
        (item) => item.key === history.at(-1),
      );
      growth =
        previous && previous.growthGrams <= 1300 !== food.growthGrams <= 1300
          ? pool
          : 0;
      history = [food.key];
      break;
    }
    case "nibble":
      growth = Math.min(NIBBLE_GRAMS, pool);
      history = [];
      break;
    case "feast":
      growth = Math.floor(pool / FEAST_GRAMS) * FEAST_GRAMS;
      history = [];
      break;
    default:
      growth = pool;
      history = [];
      break;
  }
  const cap =
    nextUpgrade(dolphin.stage)?.weightGrams ?? POND_RULES.maxWeightGrams;
  if (style !== "nibble" && total + added >= cap) {
    growth = pool;
    cycle = 0;
    history = [];
  }
  return {
    ...dolphin,
    weightGrams: dolphin.weightGrams + growth,
    storedNutritionGrams: pool - growth,
    feedingCycle: cycle,
    dietHistory: history.join(","),
    hungry: false,
    dailyBurnGrams: dailyBurnGrams(total + added),
    foodEfficiencyPercent: foodEfficiencyPercent(total + added),
  };
}

export function digestNibble(dolphin: PondDolphin): PondDolphin {
  const amount = Math.min(NIBBLE_GRAMS, dolphin.storedNutritionGrams ?? 0);
  return {
    ...dolphin,
    weightGrams: dolphin.weightGrams + amount,
    storedNutritionGrams: (dolphin.storedNutritionGrams ?? 0) - amount,
    hungry: false,
  };
}
