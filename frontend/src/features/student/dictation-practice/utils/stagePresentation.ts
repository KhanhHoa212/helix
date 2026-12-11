import type { DictationGradeBand, PracticeStageSummary } from "../types";

const SLUG_ICON_MAP: Record<string, string> = {
  "daily-life-coffee": "☕",
  "a1-morning-coffee-run": "☕",
  "school-life": "🏫",
  "a1-school-campus-life": "🏫",
  "shopping-deals": "🛍️",
  "a2-shopping-market-deals": "🛍️",
  "restaurant-food": "🍜",
  "a1-daily-habits-routine": "⏰",
  "travel-airport": "✈️",
  "a2-airport-hotel-checkin": "✈️",
  "tech-coding": "💻",
  "b1-tech-digital-world": "💻",
  "sports-fitness": "🏃",
  "a2-health-sports-energy": "🏃",
  "workplace-standup": "💼",
  "b1-standup-workplace-updates": "💼",
  "music-hobbies": "🎧",
  "a2-sound-traps-ed-endings": "🎧",
  "nature-animals": "🌿",
  "b1-storytelling-past-moments": "📖",
  "slang-idioms": "💬",
  "b2-negotiation-persuasion": "🤝",
  "academic-ielts": "🎓",
  "b2-academic-critical-thinking": "🎓",
  "personal-starter-1-animals-family": "🐾",
  "personal-starter-2-school-backpack": "🎒",
  "personal-starter-3-past-tense-stories": "📘",
  "personal-starter-4-exam-writing-core": "📝",
  "personal-starter-5-family-kitchen": "🍚",
  "personal-starter-6-debate-connectors": "🗣️",
  "primary-animals-pets": "🐶",
  "primary-family-home": "🏡",
  "primary-colors-weather-play": "🌈",
  "secondary-school-clubs-hobbies": "🤖",
  "secondary-healthy-teen-routines": "🥗",
  "secondary-green-community-earth": "♻️",
  "highschool-future-careers": "💼",
  "highschool-science-discovery": "🔬",
  "highschool-ielts-essay-skills": "✍️",
};

const CATEGORY_ICON_MAP: Record<string, string> = {
  DailyLife: "☕",
  Education: "🏫",
  FoodDining: "🍜",
  Travel: "✈️",
  Technology: "💻",
  SportsFitness: "🏃",
  Business: "💼",
  Work: "💼",
  ArtsCulture: "🎧",
  Environment: "🌿",
  Communication: "💬",
  Academic: "🎓",
  Pronunciation: "🔊",
  CustomGrammar: "✨",
};

export function getStageIcon(
  stage: Pick<PracticeStageSummary, "slug" | "category" | "source">,
): string {
  if (SLUG_ICON_MAP[stage.slug]) return SLUG_ICON_MAP[stage.slug];
  if (CATEGORY_ICON_MAP[stage.category])
    return CATEGORY_ICON_MAP[stage.category];
  if (stage.source === "AiGenerated") return "🤖";
  return "🎯";
}

export function isPersonalStarterStage(
  stage: Pick<PracticeStageSummary, "slug">,
): boolean {
  return stage.slug.startsWith("personal-starter-");
}

export function isCustomStage(
  stage: Pick<PracticeStageSummary, "category" | "slug">,
): boolean {
  return stage.category === "CustomGrammar" || stage.slug.startsWith("custom-");
}

export function resolveStageGradeBand(
  stage: Pick<PracticeStageSummary, "gradeBand" | "cefrLevel">,
): DictationGradeBand {
  const explicit = String(stage.gradeBand ?? "")
    .trim()
    .toUpperCase();
  if (explicit === "CAP1") return "Cap1";
  if (explicit === "CAP2") return "Cap2";
  if (explicit === "CAP3") return "Cap3";

  const cefr = String(stage.cefrLevel ?? "")
    .trim()
    .toUpperCase();
  if (cefr === "A1") return "Cap1";
  if (cefr === "A2") return "Cap2";
  return "Cap3";
}
