/**
 * How a finished placement attempt is described to the student. Kept free of UI, API and i18n imports so the rules
 * can be tested on their own.
 *
 * A test can end without a level for different reasons, and the student should be told which one:
 * - enough was answered, yet no level held up: "not yet at level X",
 * - the student ended it early,
 * - the time ran out,
 * - or too little was answered to say anything.
 */
export interface PlacementAttemptFacts {
  estimatedCefr: string | null;
  /** Why the attempt ended (StudentFinished, TimeExpired, ...). Null when the result carries no readable evidence. */
  completionReason: string | null;
  /** Set when enough was answered everywhere but no level held up: the level that was not reached. */
  notReachedLevel?: string | null;
}

export type PlacementAttemptKind =
  | "level"
  | "belowRange"
  | "endedEarly"
  | "timeExpired"
  | "noLevel";

export function placementAttemptKind(
  attempt: PlacementAttemptFacts,
): PlacementAttemptKind {
  if (attempt.estimatedCefr) return "level";
  // Said before the reason: a student who stopped (or ran out of time) after answering enough still has a result worth
  // describing, and "not yet at level X" says more than "ended early".
  if (attempt.notReachedLevel) return "belowRange";
  if (attempt.completionReason === "TimeExpired") return "timeExpired";
  if (attempt.completionReason === "StudentFinished") return "endedEarly";
  return "noLevel";
}

/**
 * The note "this level comes from an older test" explains a newer test that tried to set a level and could not.
 * A test the student ended early or that ran out of time never had a fair chance to, so it needs no such
 * explanation. A result with an unknown reason keeps the note, as before.
 */
export function shouldExplainSkippedResult(
  attempt: PlacementAttemptFacts,
): boolean {
  const kind = placementAttemptKind(attempt);
  return kind === "noLevel" || kind === "belowRange";
}

/**
 * Whole minutes left until `expiresAt`, rounded up so "0 minutes left" is never shown while time remains. Null when the
 * time is unknown or already over: a test with no time left is not offered for resuming.
 */
export function minutesLeft(
  expiresAt: string | null | undefined,
  now: number,
): number | null {
  if (!expiresAt) return null;
  const remaining = Date.parse(expiresAt) - now;
  return Number.isFinite(remaining) && remaining > 0
    ? Math.ceil(remaining / 60000)
    : null;
}

/** A wait, split for display. At most two parts are shown: the largest unit and the next one down. */
export interface WaitParts {
  days: number;
  hours: number;
  minutes: number;
}

/**
 * The time until `availableAt` as days, hours and minutes, rounded up to the minute so "0 minutes" is never shown while
 * time remains. Null when the time is unknown or already over: the wait has ended.
 */
export function waitParts(
  availableAt: string | null | undefined,
  now: number,
): WaitParts | null {
  const total = minutesLeft(availableAt, now);
  if (total === null) return null;
  return {
    days: Math.floor(total / 1440),
    hours: Math.floor((total % 1440) / 60),
    minutes: total % 60,
  };
}
