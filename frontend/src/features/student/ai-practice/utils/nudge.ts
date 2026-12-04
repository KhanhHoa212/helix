/**
 * Gentle nudges for a learner who does not know what to say. The partner never speaks into a silence at once:
 * people need time to think. After a while it says something kind and puts a suggestion on screen, and later it
 * reads that suggestion out. That is all, and only twice per turn.
 */

/** Seconds of silence (after the partner finished) before the first and the second nudge. */
const GUIDED_NUDGE_AT = [8, 16] as const;
const OTHER_NUDGE_AT = [12, 24] as const;

/** Short, kind lines that say nothing about the scenario, so they fit every character. */
export const NUDGE_PHRASES = [
  "No rush, take your time!",
  "Take your time, I'm listening.",
  "Whenever you're ready!",
  "It's okay, think about it.",
] as const;

/** 0 = nothing yet, 1 = encourage and show a suggestion, 2 = read the suggestion out. */
export function nudgeStage(idleSeconds: number, isGuided: boolean): 0 | 1 | 2 {
  const [first, second] = isGuided ? GUIDED_NUDGE_AT : OTHER_NUDGE_AT;
  if (idleSeconds >= second) return 2;
  if (idleSeconds >= first) return 1;
  return 0;
}

export const youCouldSay = (suggestion: string) => `You could say: ${suggestion}`;
