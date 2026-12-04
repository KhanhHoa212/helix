import type { SelfStudyLevelProgress, SelfStudySkill } from "./types";

export interface SkillVisualTheme {
  iconBg: string;
  iconText: string;
  hoverBorder: string;
  barFill: string;
  badgeBg: string;
  badgeText: string;
}

/** Subtle per-skill identity palette matching SkillMatrixWorkspace tokens. */
export const SELF_STUDY_SKILL_THEMES: Record<SelfStudySkill, SkillVisualTheme> =
  {
    Grammar: {
      iconBg: "bg-indigo-50/90",
      iconText: "text-indigo-600",
      hoverBorder: "hover:border-indigo-300",
      barFill: "bg-indigo-500",
      badgeBg: "bg-indigo-50/90 border-indigo-200/70",
      badgeText: "text-indigo-800",
    },
    Vocabulary: {
      iconBg: "bg-emerald-50/90",
      iconText: "text-emerald-600",
      hoverBorder: "hover:border-emerald-300",
      barFill: "bg-emerald-500",
      badgeBg: "bg-emerald-50/90 border-emerald-200/70",
      badgeText: "text-emerald-800",
    },
    Reading: {
      iconBg: "bg-sky-50/90",
      iconText: "text-sky-600",
      hoverBorder: "hover:border-sky-300",
      barFill: "bg-sky-500",
      badgeBg: "bg-sky-50/90 border-sky-200/70",
      badgeText: "text-sky-800",
    },
  };

export type LevelProgressVisualKey =
  | "selfStudy:hub.progressReadyRetake"
  | "selfStudy:hub.progressCeiling"
  | "selfStudy:hub.progressTop"
  | "selfStudy:hub.progressCollecting"
  | "selfStudy:hub.progressNeedCorrect"
  | "selfStudy:hub.progressNeedSession";

export interface LevelProgressVisual {
  /** Strictly derived from server-returned counts (0–100); never fabricated. */
  percent: number;
  tone: "skill" | "emerald" | "amber";
  labelKey: LevelProgressVisualKey;
  values: Record<string, string | number>;
}

const clampPercent = (num: number, den: number) => {
  if (den <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((num / den) * 100)));
};

/**
 * Computes a truthful progress-bar model directly from the server's `SelfStudyLevelProgress` state
 * so Learning Hub skill cards and the Proficiency Profile skill inspector stay 100% consistent.
 */
export function computeLevelProgressVisual(
  progress: SelfStudyLevelProgress,
): LevelProgressVisual {
  if (progress.readyForPlacementRetake) {
    return {
      percent: 100,
      tone: "amber",
      labelKey: "selfStudy:hub.progressReadyRetake",
      values: { level: progress.level },
    };
  }
  if (!progress.nextLevel) {
    return {
      percent: 100,
      tone: "emerald",
      labelKey: progress.cappedByPlacement
        ? "selfStudy:hub.progressCeiling"
        : "selfStudy:hub.progressTop",
      values: { level: progress.level },
    };
  }
  if (progress.answered < progress.window) {
    return {
      percent: clampPercent(progress.answered, progress.window),
      tone: "skill",
      labelKey: "selfStudy:hub.progressCollecting",
      values: {
        answered: progress.answered,
        window: progress.window,
        level: progress.level,
      },
    };
  }
  if (progress.correct < progress.neededCorrect) {
    return {
      percent: clampPercent(progress.correct, progress.neededCorrect),
      tone: "skill",
      labelKey: "selfStudy:hub.progressNeedCorrect",
      values: {
        correct: progress.correct,
        needed: progress.neededCorrect,
        next: progress.nextLevel,
      },
    };
  }
  return {
    percent: clampPercent(progress.sessions, progress.minSessions),
    tone: "emerald",
    labelKey: "selfStudy:hub.progressNeedSession",
    values: {
      sessions: progress.sessions,
      minSessions: progress.minSessions,
      next: progress.nextLevel,
    },
  };
}
