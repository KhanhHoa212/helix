/** Water absorbs contrast and warm light as the dolphin moves away. */
export function waterDepth(depth: number) {
  const near = Math.max(0, Math.min(1, depth));
  return {
    scale: 0.62 + 0.38 * near,
    opacity: 0.62 + 0.38 * near,
    filter: `saturate(${(0.68 + 0.32 * near).toFixed(2)}) brightness(${(0.87 + 0.13 * near).toFixed(2)}) blur(${((1 - near) * 0.7).toFixed(2)}px)`,
  };
}

export interface PondSwimBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PointerSwimTarget {
  tx: number;
  ty: number;
  tz: number;
  nextFace: 1 | -1;
  dx: number;
  dy: number;
  dist: number;
  turned: boolean;
}

/**
 * Resolves smooth pointer-follow swim steering while avoiding rapid flip jitter
 * inside the horizontal deadzone near the dolphin's center.
 */
export function resolvePointerSwimTarget(input: {
  pointerX: number;
  pointerY: number;
  fishX: number;
  fishY: number;
  currentFace: 1 | -1;
  bounds: PondSwimBounds;
  turnDeadzonePx?: number;
}): PointerSwimTarget {
  const deadzone = input.turnDeadzonePx ?? 48;
  const tx = Math.max(
    input.bounds.left,
    Math.min(input.bounds.right, input.pointerX),
  );
  const ty = Math.max(
    input.bounds.top,
    Math.min(input.bounds.bottom, input.pointerY),
  );
  const dx = tx - input.fishX;
  const dy = ty - input.fishY;
  const dist = Math.hypot(dx, dy);

  const nextFace: 1 | -1 =
    Math.abs(dx) > deadzone ? (dx >= 0 ? 1 : -1) : input.currentFace;

  return {
    tx,
    ty,
    tz: 0.92,
    nextFace,
    dx,
    dy,
    dist,
    turned: nextFace !== input.currentFace,
  };
}
