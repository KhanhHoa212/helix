import type { DictationPlayStyle } from "../types";

export type RoundOutcome = "won" | "lost";

export interface RoundProgressSnapshot {
  queueIdx: number;
  activeCount: number;
  hits: number;
  misses: number;
  hearts: number;
  finished: boolean;
}

/**
 * Resolves whether an active arcade round has reached a terminal state.
 * Returns null while the round is still in progress or already locked as finished.
 */
export function resolveRoundOutcome(
  state: RoundProgressSnapshot,
  totalTargets: number,
  playStyle: DictationPlayStyle,
): RoundOutcome | null {
  if (state.finished || totalTargets <= 0) {
    return null;
  }

  if (playStyle === "Challenge" && state.hearts <= 0) {
    return "lost";
  }

  const allSpawned = state.queueIdx >= totalTargets;
  const allCleared = state.activeCount === 0;
  const allResolved = state.hits + state.misses >= totalTargets;

  if (allSpawned && allCleared && allResolved) {
    return "won";
  }

  return null;
}

/**
 * Guards keyboard/choice handlers so finished or paused rounds never accept stray inputs.
 */
export function canAcceptArenaInput(state: {
  finished: boolean;
  paused: boolean;
  activeCount: number;
}): boolean {
  return !state.finished && !state.paused && state.activeCount > 0;
}
