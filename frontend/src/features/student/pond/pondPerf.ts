/**
 * Rendering quality shared by every animated part of the pond.
 *
 * "lite" keeps the dolphin and the water moving but drops the effects that
 * cost the most on slow machines. It starts on for very small devices and
 * turns on by itself if the pond cannot hold a smooth frame rate.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

function startsLite() {
  if (typeof navigator === "undefined") return false;
  const cores = navigator.hardwareConcurrency ?? 8;
  const memory =
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores <= 2 || memory <= 2;
}

let lite = startsLite();

export const pondPerf = {
  get lite() {
    return lite;
  },
  setLite(next: boolean) {
    if (next === lite) return;
    lite = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Below this average frame rate, the pond switches to lite rendering. */
const SLOW_FPS = 42;

/**
 * Feed it the time of each real animation frame. After a few seconds of
 * frames that average too slow, it switches the pond to lite rendering.
 */
export function createFrameMonitor() {
  let total = 0;
  let frames = 0;
  return {
    frame(dt: number) {
      if (lite) return;
      total += dt;
      frames++;
      if (total < 3) return;
      if (total / frames > 1 / SLOW_FPS) pondPerf.setLite(true);
      total = 0;
      frames = 0;
    },
    /** Forget frames from before a pause, so a resume is not counted as slow. */
    reset() {
      total = 0;
      frames = 0;
    },
  };
}
