import type { PondDolphin, PondItem } from "./pondTypes";
import {
  cappedFoodGrowth,
  dailyBurnGrams,
  foodEfficiencyPercent,
} from "./pondCatalog";

export const nutritionWeight = (dolphin: PondDolphin) =>
  dolphin.weightGrams + (dolphin.storedNutritionGrams ?? 0);

/** Mirrors the server: food goes straight into weight, the same for every species. */
export function planMeal(dolphin: PondDolphin, food: PondItem) {
  const total = nutritionWeight(dolphin);
  const added = cappedFoodGrowth(food.growthGrams, total, dolphin.stage);
  return {
    ...dolphin,
    weightGrams: total + added,
    storedNutritionGrams: 0,
    feedingCycle: 0,
    dietHistory: "",
    hungry: false,
    fedToday: true,
    dailyBurnGrams: dailyBurnGrams(total + added, true),
    foodEfficiencyPercent: foodEfficiencyPercent(total + added),
  };
}
