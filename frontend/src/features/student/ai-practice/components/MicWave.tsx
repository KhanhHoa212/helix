import { useEffect, useRef } from "react";
import { cn } from "@/shared/utils/cn";

/** A bell shape: the bars in the middle jump the most. */
function bellWeights(count: number): number[] {
  const middle = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => 0.5 + 0.5 * Math.cos((Math.PI * (i - middle)) / (count + 1)));
}

/** Bars never shrink to nothing: a small row still says "the mic is on". */
const MIN_HEIGHT = 0.2;

interface MicWaveProps {
  /** 0–1 live microphone level. */
  level: number;
  /** How many bars, or the exact weights (how much each bar follows the level) to use. */
  bars?: number | number[];
  /** Colour comes from the text colour: the bars are drawn in `currentColor`. */
  className?: string;
}

/**
 * Sound-wave bars that jump with the voice while the microphone is recording. They are moved straight
 * on the elements every animation frame (no re-render per frame): a fast rise and a slower fall follow
 * the level, and each bar adds its own small wobble so they do not move in lockstep.
 */
export function MicWave({ level, bars = 5, className }: MicWaveProps) {
  const weights = Array.isArray(bars) ? bars : bellWeights(bars);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const levelRef = useRef(level);
  const weightsRef = useRef(weights);

  useEffect(() => {
    levelRef.current = level;
    weightsRef.current = weights;
  });

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let smooth = 0;
    let last = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const target = levelRef.current;
      const rate = target > smooth ? 1 - Math.exp(-dt / 40) : 1 - Math.exp(-dt / 160);
      smooth += (target - smooth) * rate;

      barRefs.current.forEach((el, i) => {
        if (!el) return;
        const wobble = reduceMotion ? 1 : 0.65 + 0.35 * Math.sin(now / (90 + i * 37) + i * 1.7);
        const height = MIN_HEIGHT + (1 - MIN_HEIGHT) * Math.min(1, smooth * 1.1 * (weightsRef.current[i] ?? 1) * wobble);
        el.style.transform = `scaleY(${height.toFixed(3)})`;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <span aria-hidden className={cn("flex h-7 items-center gap-[3px]", className)}>
      {weights.map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            barRefs.current[i] = el;
          }}
          className="h-full w-[3px] rounded-full bg-current will-change-transform"
          style={{ transform: `scaleY(${MIN_HEIGHT})` }}
        />
      ))}
    </span>
  );
}
