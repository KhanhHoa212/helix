import type { ShooterPace, ShooterSubMode } from "./wordShooterTargets";

export interface RainCardSnapshot {
  uid?: string;
  xPct: number;
  yPct: number;
  speedMultiplier?: number;
}

export interface RainPaceProfile {
  speedPerSec: number;
  maxConcurrent: number;
  spawnIntervalMs: number;
  minHorizontalGapPct: number;
  minVerticalGapPct: number;
}

export interface RainSpawnPlacement {
  xPct: number;
  yPct: number;
  speedMultiplier: number;
}

const STANDARD_RAIN_LANES = [17, 33, 50, 67, 81] as const;
const METEOR_RAIN_LANES = [22, 41, 60, 77] as const;
const SPEED_VARIATIONS = [0.94, 1.0, 1.06] as const;

export function getRainLanesForMode(subMode: ShooterSubMode): readonly number[] {
  return subMode === "meteor" ? METEOR_RAIN_LANES : STANDARD_RAIN_LANES;
}

export function getRainPaceProfile(
  pace: ShooterPace,
  subMode: ShooterSubMode,
): RainPaceProfile {
  const baseSpeed = pace === "easy" ? 4.2 : pace === "normal" ? 5.8 : 8.0;
  const factor = subMode === "word" ? 1 : subMode === "meteor" ? 0.8 : 0.78;

  const maxConcurrent =
    subMode === "sound"
      ? pace === "easy"
        ? 1
        : 2
      : subMode === "meteor"
        ? pace === "easy"
          ? 1
          : 2
        : subMode === "meaning"
          ? pace === "easy"
            ? 2
            : 3
          : pace === "easy"
            ? 2
            : pace === "normal"
              ? 3
              : 4;

  const spawnIntervalMs =
    subMode === "sound"
      ? pace === "easy"
        ? 2400
        : pace === "normal"
          ? 2200
          : 1850
      : subMode === "meteor"
        ? pace === "easy"
          ? 2200
          : pace === "normal"
            ? 2000
            : 1650
        : subMode === "meaning"
          ? pace === "easy"
            ? 2100
            : pace === "normal"
              ? 1650
              : 1300
          : pace === "easy"
            ? 2150
            : pace === "normal"
              ? 1700
              : 1250;

  return {
    speedPerSec: baseSpeed * factor,
    maxConcurrent,
    spawnIntervalMs,
    minHorizontalGapPct: subMode === "meteor" ? 20 : 15,
    minVerticalGapPct: subMode === "meteor" ? 32 : 24,
  };
}

/**
 * Picks a horizontal rain lane that stays safely clear of every active falling card
 * in both X and Y, returning null if the upper playfield needs another beat to clear.
 */
export function pickRainSpawnSlot(params: {
  subMode: ShooterSubMode;
  pace: ShooterPace;
  queueIdx: number;
  activeCards: readonly RainCardSnapshot[];
  lastLaneX: number | null;
  spawnYPct?: number;
}): RainSpawnPlacement | null {
  const {
    subMode,
    pace,
    queueIdx,
    activeCards,
    lastLaneX,
    spawnYPct = 10,
  } = params;
  const lanes = getRainLanesForMode(subMode);
  const profile = getRainPaceProfile(pace, subMode);

  const safeLanes = lanes.filter((laneX) => {
    for (const card of activeCards) {
      const dx = Math.abs(card.xPct - laneX);
      if (dx < profile.minHorizontalGapPct) {
        if (card.yPct < spawnYPct + profile.minVerticalGapPct) {
          return false;
        }
      }
    }
    return true;
  });

  if (safeLanes.length === 0) {
    return null;
  }

  // Prefer lanes different from the previous spawn and farthest from upper active cards.
  const ranked = [...safeLanes].sort((a, b) => {
    const repeatPenaltyA = lastLaneX !== null && a === lastLaneX ? -25 : 0;
    const repeatPenaltyB = lastLaneX !== null && b === lastLaneX ? -25 : 0;

    const minDistA = activeCards.reduce(
      (min, c) =>
        c.yPct < 60 ? Math.min(min, Math.abs(c.xPct - a)) : min,
      100,
    );
    const minDistB = activeCards.reduce(
      (min, c) =>
        c.yPct < 60 ? Math.min(min, Math.abs(c.xPct - b)) : min,
      100,
    );

    const scoreA = minDistA + repeatPenaltyA;
    const scoreB = minDistB + repeatPenaltyB;
    if (scoreA !== scoreB) return scoreB - scoreA;

    const rotA = (lanes.indexOf(a) - (queueIdx % lanes.length) + lanes.length) % lanes.length;
    const rotB = (lanes.indexOf(b) - (queueIdx % lanes.length) + lanes.length) % lanes.length;
    return rotA - rotB;
  });

  const chosenX = ranked[0];
  let speedMultiplier: number =
    SPEED_VARIATIONS[queueIdx % SPEED_VARIATIONS.length];

  // Never let an upper card move faster than a card below it in the same lane.
  for (const card of activeCards) {
    if (Math.abs(card.xPct - chosenX) < profile.minHorizontalGapPct) {
      speedMultiplier = Math.min(speedMultiplier, card.speedMultiplier ?? 1);
    }
  }

  return {
    xPct: chosenX,
    yPct: spawnYPct,
    speedMultiplier,
  };
}

/**
 * Returns the lowest active card (nearest to the defense line) for automatic targeting.
 */
export function pickLowestActiveCard<T extends RainCardSnapshot>(
  cards: readonly T[],
): T | null {
  if (cards.length === 0) return null;
  return cards.reduce((lowest, card) =>
    card.yPct > lowest.yPct ? card : lowest,
  );
}

/**
 * Nudges an explosion XP tag away from active falling cards so transient badges never cover words.
 */
export function pickPopupSafeSpot(params: {
  originX: number;
  originY: number;
  activeCards: readonly RainCardSnapshot[];
}): { xPct: number; yPct: number } {
  const { originX, originY, activeCards } = params;
  const candidateOffsets = [
    { dx: 0, dy: -4 },
    { dx: -16, dy: -6 },
    { dx: 16, dy: -6 },
    { dx: -22, dy: 4 },
    { dx: 22, dy: 4 },
  ];

  let best = {
    xPct: Math.max(14, Math.min(82, originX)),
    yPct: Math.max(16, Math.min(76, originY - 4)),
  };
  let bestScore = -1;

  for (const offset of candidateOffsets) {
    const xPct = Math.max(14, Math.min(82, originX + offset.dx));
    const yPct = Math.max(16, Math.min(76, originY + offset.dy));
    const minCardDistance = activeCards.reduce((min, card) => {
      const dist = Math.hypot((card.xPct - xPct) * 0.9, card.yPct - yPct);
      return Math.min(min, dist);
    }, 100);

    if (minCardDistance >= 22) {
      return { xPct, yPct };
    }
    if (minCardDistance > bestScore) {
      bestScore = minCardDistance;
      best = { xPct, yPct };
    }
  }

  return best;
}
