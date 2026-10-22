import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import type { AiScenarioPreset, StudentAiContextSummary } from "../types";

export const DEFAULT_SCENARIOS: AiScenarioPreset[] = [
  {
    id: "everyday-intro",
    title: "School & Friends",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Listening & Speaking",
    cefrLevel: "A2",
    aiRole: "Classmate",
    openingPrompt:
      "Hi there! How was your week at school? Did you do anything fun after class?",
    suggestedStarters: [
      "My week was great! Yesterday I played football with my friends.",
      "It was a bit busy because we had an English test.",
    ],
    focusTags: [
      "listening",
      "speaking",
      "school",
      "daily life",
      "friends",
      "classmates",
      "conversation",
    ],
  },
  {
    id: "music-movies",
    title: "Music & Movies",
    goalCategory: LEARNING_GOAL_PRESETS[2],
    targetSkill: "Vocabulary & Opinions",
    cefrLevel: "A2",
    aiRole: "Music Club Friend",
    openingPrompt:
      "I love listening to English songs to learn new words! What kind of music or movies do you enjoy watching?",
    suggestedStarters: [
      "I really like pop music and animated movies.",
      "I often watch action movies with English subtitles.",
    ],
    focusTags: [
      "vocabulary",
      "opinions",
      "music",
      "movies",
      "hobbies",
      "entertainment",
    ],
  },
  {
    id: "school-grades",
    title: "Learning Goals",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Spoken Grammar",
    cefrLevel: "B1",
    aiRole: "Study Coach",
    openingPrompt:
      "Let's practice building accurate sentences! Tell me about a goal you want to achieve this semester.",
    suggestedStarters: [
      "This semester, I want to improve my listening score.",
      "I am practicing speaking every day to feel more confident.",
    ],
    focusTags: [
      "grammar",
      "goals",
      "study",
      "accuracy",
      "sentences",
      "academic",
    ],
  },
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

export interface RecommendationResult {
  recommendedScenario: AiScenarioPreset;
  reason?: string;
}

export function recommendScenario(
  context?: StudentAiContextSummary | null,
  scenarios: AiScenarioPreset[] = DEFAULT_SCENARIOS,
): RecommendationResult {
  if (!scenarios.length) {
    throw new Error("No scenarios available");
  }

  const fallback = scenarios[0];
  if (!context) {
    return { recommendedScenario: fallback };
  }

  // 1. Check weakest skill first
  if (context.weakestSkill?.name) {
    const skillNorm = normalizeText(context.weakestSkill.name);
    const matched = scenarios.find((s) =>
      s.focusTags?.some((tag) => {
        const tagNorm = normalizeText(tag);
        return tagNorm.includes(skillNorm) || skillNorm.includes(tagNorm);
      }),
    );

    if (matched) {
      return {
        recommendedScenario: matched,
        reason: `Recommended for you because ${context.weakestSkill.name} is currently your lowest skill (${context.weakestSkill.percent}%).`,
      };
    }
  }

  // 2. Check learning goals
  if (context.learningGoals && context.learningGoals.length > 0) {
    for (const goal of context.learningGoals) {
      const goalNorm = normalizeText(goal);
      const matched = scenarios.find((s) =>
        s.focusTags?.some((tag) => {
          const tagNorm = normalizeText(tag);
          return goalNorm.includes(tagNorm) || tagNorm.includes(goalNorm);
        }),
      );
      if (matched) {
        return {
          recommendedScenario: matched,
          reason: `Recommended based on your goal: "${goal}".`,
        };
      }
    }
  }

  return { recommendedScenario: fallback };
}
