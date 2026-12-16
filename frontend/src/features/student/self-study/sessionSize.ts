/** The session sizes the server accepts for Grammar and Vocabulary. */
export const SESSION_SIZES = [5, 10, 15, 20] as const;
export type SessionSize = (typeof SESSION_SIZES)[number];
/** Default pace is 15 min/day, which maps to 10-question Grammar/Vocabulary drills. */
export const DEFAULT_SESSION_SIZE: SessionSize = 10;

const STORAGE_KEY = "helix.selfStudy.sessionSize";

/**
 * Derives the Grammar/Vocabulary drill length from the student's daily study pace (`5 / 10 / 15 min/day`).
 * - 5 min/day (busy day): 5 questions (~3–5 min).
 * - 10 or 15 min/day (balanced / full 3-step plan): 10 questions (leaves room for Speaking & Listening,
 *   and reaches the 20-question promotion bar in two sets).
 */
export function sessionSizeForGoal(
  goalMinutes: number | null | undefined,
): SessionSize {
  if (
    typeof goalMinutes === "number" &&
    Number.isFinite(goalMinutes) &&
    goalMinutes <= 5
  ) {
    return 5;
  }
  return 10;
}

/** Remembers the pace-derived size on this device as a fallback when a practice screen reloads directly. */
export function rememberSessionSize(size: SessionSize): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(size));
  } catch {
    // Private window or blocked storage: the server's daily pace still drives the current visit.
  }
}

/**
 * Resolves the drill size: always follows `goalMinutes` when known from the daily plan, and falls back to the
 * last pace-derived size stored on this device (normalized to 5 or 10).
 */
export function readSessionSize(
  goalMinutes?: number | null,
): SessionSize {
  if (typeof goalMinutes === "number" && Number.isFinite(goalMinutes)) {
    return sessionSizeForGoal(goalMinutes);
  }
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY));
    if (stored === 5 || stored === 10) return stored;
    return DEFAULT_SESSION_SIZE;
  } catch {
    return DEFAULT_SESSION_SIZE;
  }
}
