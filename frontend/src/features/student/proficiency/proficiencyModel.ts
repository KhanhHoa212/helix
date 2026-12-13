/**
 * What the proficiency page says about each skill. Kept free of UI, API and i18n imports so the rules can be tested on
 * their own.
 *
 * The page never invents a level: a skill is shown at the level a measurement supports, or as "not measured yet".
 */
export const CEFR_LEVELS = [
  "PreA1",
  "A1",
  "A2",
  "B1",
  "B2",
  "C1",
  "C2",
] as const;
export type CefrBand = (typeof CEFR_LEVELS)[number];

/** Skills the placement test measures when nothing says otherwise, in the order they are shown. */
export const MEASURED_SKILLS = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
] as const;

/**
 * Skills that have no measured level yet (no test measures them); they are listed so the profile is complete.
 * Writing is left out on purpose: nothing records Writing evidence yet, so it would always show as empty.
 */
export const OTHER_SKILLS = ["Speaking", "Pronunciation"] as const;

/** Real student practice routes shared by skill cards and proficiency next steps. */
export const SKILL_PRACTICE_ROUTE: Record<string, string> = {
  // The Learning Hub only picks out the skill's row; the student starts the set.
  Grammar: "/student/learning?skill=Grammar",
  Vocabulary: "/student/learning?skill=Vocabulary",
  Reading: "/student/learning?skill=Reading",
  Listening: "/student/learning?category=listening",
  Speaking: "/student/learning?category=roleplay",
  Pronunciation: "/student/learning?category=roleplay",
};

const ALL_SKILLS: readonly string[] = [...MEASURED_SKILLS, ...OTHER_SKILLS];

export interface SkillLevelFacts {
  skill: string;
  level: string | null;
  heldLevel: string | null;
  status: string;
  confidence: number;
  source: string | null;
  measuredAt: string | null;
}

/** Where a level sits on the scale, 0 (PreA1) to 6 (C2). Null for anything that is not a level. */
export function levelIndex(level: string | null | undefined): number | null {
  const index = CEFR_LEVELS.indexOf(level as CefrBand);
  return index >= 0 ? index : null;
}

export type SkillState =
  /** A level is measured and nothing is waiting on a second test. */
  | "measured"
  /** A level is measured, and a lower newest result waits for a second one before it comes down. */
  | "holding"
  /** Some evidence exists, not enough to name a level. */
  | "gathering"
  /** Nothing measured for this skill. */
  | "unmeasured";

export function skillState(
  skill: SkillLevelFacts | null | undefined,
): SkillState {
  if (!skill) return "unmeasured";
  if (levelIndex(skill.level) !== null) {
    return levelIndex(skill.heldLevel) !== null ? "holding" : "measured";
  }
  return skill.status === "Emerging" || skill.status === "Developing"
    ? "gathering"
    : "unmeasured";
}

export interface SkillRow {
  skill: string;
  state: SkillState;
  level: string | null;
  heldLevel: string | null;
  confidence: number;
  source: string | null;
  measuredAt: string | null;
}

/**
 * The rows of the skills list. Every skill in `order` appears, whether the student has state for it or not, so a missing
 * skill reads as "not measured yet" and never disappears.
 */
export function skillRows(
  levels: readonly SkillLevelFacts[] | null | undefined,
  order: readonly string[],
): SkillRow[] {
  const bySkill = new Map((levels ?? []).map((l) => [l.skill, l]));
  return order.map((skill) => {
    const facts = bySkill.get(skill) ?? null;
    return {
      skill,
      state: skillState(facts),
      level: facts?.level ?? null,
      heldLevel: facts?.heldLevel ?? null,
      confidence: facts?.confidence ?? 0,
      source: facts?.source ?? null,
      measuredAt: facts?.measuredAt ?? null,
    };
  });
}

/**
 * How much evidence backs a skill's level, in three steps, from the 0 to 1 confidence the skill state carries. The lines
 * are the backend's own (CompanionEvidencePolicy: 0.3 is where a skill stops being "Emerging", 0.6 is what "Solid" needs).
 */
export function confidenceStep(confidence: number): "low" | "medium" | "high" {
  if (confidence >= 0.6) return "high";
  if (confidence >= 0.3) return "medium";
  return "low";
}

/**
 * Which skills go in the main list and which in the "not measured yet" list. A skill is in the main list when the test
 * covers it, or when it already has a level (so a level that exists is never hidden). `covered` is what the running test or
 * the student's last result measured; without it the placement skills are assumed.
 */
export function splitSkills(
  covered: readonly string[] | null | undefined,
  levels: readonly SkillLevelFacts[] | null | undefined,
): { measured: string[]; other: string[] } {
  const base = covered && covered.length > 0 ? covered : MEASURED_SKILLS;
  const withLevel = new Set(
    (levels ?? [])
      .filter((l) => levelIndex(l.level) !== null)
      .map((l) => l.skill),
  );
  const measured = ALL_SKILLS.filter(
    (s) => base.includes(s) || withLevel.has(s),
  );
  return { measured, other: ALL_SKILLS.filter((s) => !measured.includes(s)) };
}

/**
 * Whether a level can be called confirmed rather than provisional: every skill the test measured has a level that Final
 * evidence supports. Without the skill state (an older result, or one not yet recorded) nothing says so, so it stays
 * provisional.
 */
export function isLevelConfirmed(
  levels: readonly SkillLevelFacts[] | null | undefined,
  measuredSkills: readonly string[] | null | undefined,
): boolean {
  if (!levels || !measuredSkills || measuredSkills.length === 0) return false;
  const bySkill = new Map(levels.map((l) => [l.skill, l]));
  return measuredSkills.every(
    (s) => levelIndex(bySkill.get(s)?.level) !== null,
  );
}
