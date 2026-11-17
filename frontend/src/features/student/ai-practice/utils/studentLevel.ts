import type { StudentAiContextSummary } from "../types";

type LevelFields = Pick<
  StudentAiContextSummary,
  "effectiveCefrLevel" | "effectiveCourseLevel"
>;

/**
 * `effectiveCefrLevel` / `effectiveCourseLevel` start as "A1" / "Beginner" and nothing in the system sets them,
 * so that pair is the untouched default, not something anyone measured. Screens must not show it as the
 * student's level; a measured level comes from `placementEvidence`.
 */
export function isUnmeasuredDefaultLevel(
  context?: Partial<LevelFields> | null,
): boolean {
  const cefr = context?.effectiveCefrLevel?.trim().toUpperCase();
  const course = context?.effectiveCourseLevel?.trim().toLowerCase();
  return !cefr || (cefr === "A1" && (!course || course === "beginner"));
}

/** The level to show, or null when there is no real one. */
export function statedLevel(context?: Partial<LevelFields> | null): string | null {
  return isUnmeasuredDefaultLevel(context)
    ? null
    : (context?.effectiveCefrLevel ?? null);
}
