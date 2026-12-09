import { useEffect, useRef, type RefObject, type SVGProps } from "react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

/* Phin's body as absolute paths, so the whole tail can bend as one soft wave. */
const FIN = "M92 27C92 15 99 7 110 5C105 11 105 20 109 26L92 27Z";
const FRONT =
  "M62 50C76 30 104 22 126 30C138 34 146 42 151 50C155 51 158 53 159 56C158 60 153 62 147 63C139 69 127 73 113 76C95 80 79 88 70 94C64 98 57 97 54 90C51 77 55 61 62 50Z";
const REAR =
  "M80 52C64 58 50 74 40 92C34 102 30 108 26 114L33 119C40 112 49 105 60 100C72 94 80 87 82 76L80 52Z";
const FLUKE =
  "M30 117C20 109 10 110 3 118C13 118 21 120 27 123C23 130 23 138 28 143C31 134 33 127 32 118L30 117Z";
const BELLY =
  "M30 117C38 109 47 103 58 98C62 96 65 94 68 92C81 82 98 75 116 71C129 68 141 65 148 61C142 67 131 72 117 75C100 79 84 86 72 95C68 97 64 98.5 60 100C50 104 40 110 33 119Z";

/* The wave runs from a joint in the middle of the body down to the fluke. */
const JOINT = { x: 86, y: 66 };
const AXIS = { x: 20 - JOINT.x, y: 120 - JOINT.y };
const AXIS_LEN2 = AXIS.x * AXIS.x + AXIS.y * AXIS.y;
const NORMAL = (() => {
  const len = Math.sqrt(AXIS_LEN2);
  return { x: -AXIS.y / len, y: AXIS.x / len };
})();
const PARSED = new Map<string, { cmd: string; pts: number[] }[]>();

function bendPath(d: string, phase: number, amp: number) {
  let segs = PARSED.get(d);
  if (!segs) {
    segs = (d.match(/[MCLZ][^MCLZ]*/g) ?? []).map((part) => ({
      cmd: part[0],
      pts: (part.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number),
    }));
    PARSED.set(d, segs);
  }
  return segs
    .map(({ cmd, pts }) => {
      const out: string[] = [];
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const u = Math.max(
          0,
          ((pts[i] - JOINT.x) * AXIS.x + (pts[i + 1] - JOINT.y) * AXIS.y) /
            AXIS_LEN2,
        );
        const push = amp * u * u * Math.sin(phase - 2.2 * u);
        out.push(
          (pts[i] + NORMAL.x * push).toFixed(2),
          (pts[i + 1] + NORMAL.y * push).toFixed(2),
        );
      }
      return cmd + out.join(" ");
    })
    .join("");
}

/** Bends every `data-bend` path of a swimming Phin with one shared wave. */
function useSoftTail(
  svg: RefObject<SVGSVGElement | null>,
  active: boolean,
  speed = 0.9,
) {
  const speedRef = useRef(speed);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    const el = svg.current;
    if (
      !active ||
      !el ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const nodes = Array.from(
      el.querySelectorAll<SVGPathElement>("[data-bend]"),
    ).map((node) => ({
      node,
      d: node.getAttribute("data-bend")!,
    }));
    let phase = Math.random() * 6;
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const currentSpeed = speedRef.current;
      phase += dt * Math.PI * 2 * currentSpeed;
      const amp = 8 + Math.min(currentSpeed, 2) * 1.4;
      for (const n of nodes)
        n.node.setAttribute("d", bendPath(n.d, phase, amp));
    };
    const loop = (now: number) => {
      step(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    // Embedded previews can pause animation frames; keep the tail moving anyway.
    const watchdog = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden && now - last > 120) step(now);
    }, 60);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(watchdog);
    };
  }, [svg, active]);
}

/**
 * Phin, the HELIX dolphin. Original artwork drawn in brand colours.
 * `swim` bobs and blows bubbles; motion is removed for prefers-reduced-motion.
 */
export type PhinMood = "happy" | "excited" | "worried" | "sleepy";

export function DolphinMascot({
  size = 120,
  swim = false,
  swimSpeed = 0.9,
  mood = "happy",
  pop = false,
  popSize = "md",
  className,
  title,
}: {
  size?: number;
  swim?: boolean;
  /** Tail wave speed multiplier (cycles per second). Smoothly adjusts without resetting phase. */
  swimSpeed?: number;
  /** Facial expression, so Phin can react to what is going on. */
  mood?: PhinMood;
  /** White outline and soft shadow so Phin stands out on light and dark backgrounds. */
  pop?: boolean;
  /** Compact sticker outline for smaller floating mascots. */
  popSize?: "md" | "sm";
  className?: string;
  /** Accessible name; omit when the mascot is decorative. */
  title?: string;
}) {
  const svg = useRef<SVGSVGElement>(null);
  useSoftTail(svg, swim, swimSpeed);
  const bent = (d: string, props: SVGProps<SVGPathElement>) => (
    <path d={d} data-bend={d} {...props} />
  );
  return (
    <svg
      ref={svg}
      viewBox="0 0 160 140"
      width={size}
      height={(size * 140) / 160}
      className={cn(
        "phin",
        swim && "phin--swim",
        pop && (popSize === "sm" ? "phin--pop-sm" : "phin--pop"),
        className,
      )}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <style>{`
        .phin .phin-body{transform-origin:90px 70px}
        .phin .phin-flipper{transform-origin:96px 79px}
        .phin .phin-eye{transform-origin:128px 44px}
        .phin .phin-bubble{opacity:0}
        .phin--pop{overflow:visible;filter:drop-shadow(0 2px 0 #fff) drop-shadow(0 -2px 0 #fff) drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(0 10px 14px rgb(8 46 79 / .28))}
        .phin--pop-sm{overflow:visible;filter:drop-shadow(0 1.4px 0 rgb(255 255 255 / .94)) drop-shadow(0 -1.4px 0 rgb(255 255 255 / .94)) drop-shadow(1.4px 0 0 rgb(255 255 255 / .94)) drop-shadow(-1.4px 0 0 rgb(255 255 255 / .94)) drop-shadow(0 7px 12px rgb(8 46 79 / .24))}
        .phin .phin-zzz{opacity:0}
        @media (prefers-reduced-motion:no-preference){
          .phin .phin-zzz{animation:phin-zzz 2.8s ease-out infinite}
          .phin .phin-zzz:nth-of-type(2){animation-delay:1.4s}
          .phin .phin-spark{animation:phin-spark 1.4s ease-in-out infinite}
        }
        @keyframes phin-zzz{0%{opacity:0;transform:translate(0,0) scale(.7)}30%{opacity:1}100%{opacity:0;transform:translate(8px,-18px) scale(1.1)}}
        @keyframes phin-spark{0%,100%{opacity:.3;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
        .phin .phin-spark{transform-box:fill-box;transform-origin:center}
        @media (prefers-reduced-motion:no-preference){
          .phin--swim .phin-body{animation:phin-bob 2.4s cubic-bezier(.45,0,.55,1) infinite}
          .phin--swim .phin-flipper{animation:phin-paddle 1.4s cubic-bezier(.45,0,.55,1) infinite}
          .phin--swim .phin-eye{animation:phin-blink 4.2s infinite}
          .phin--swim .phin-bubble{animation:phin-bubble 2.6s ease-in infinite}
          .phin--swim .phin-bubble:nth-of-type(2){animation-delay:.9s}
          .phin--swim .phin-bubble:nth-of-type(3){animation-delay:1.7s}
        }
        @keyframes phin-bob{0%,100%{transform:translateY(2px) rotate(-2deg) scale(1.02,.98)}50%{transform:translateY(-4px) rotate(3deg) scale(.98,1.03)}}
        @keyframes phin-paddle{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(16deg)}}
        @keyframes phin-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
        @keyframes phin-bubble{0%{opacity:0;transform:translateY(0)}20%{opacity:.9}100%{opacity:0;transform:translateY(-30px)}}
      `}</style>
      <g fill="none" stroke="var(--blue-300)" strokeWidth="1.6">
        <circle className="phin-bubble" cx="154" cy="44" r="3.4" />
        <circle className="phin-bubble" cx="148" cy="36" r="2.4" />
        <circle className="phin-bubble" cx="156" cy="28" r="1.8" />
      </g>
      <g className="phin-body">
        <path d={FIN} fill="var(--blue-600)" />
        {/* tail and body bend together, so the fluke never comes apart */}
        {bent(FRONT, { fill: "var(--blue-500)" })}
        {bent(REAR, { fill: "var(--blue-500)" })}
        {bent(FLUKE, { fill: "var(--blue-600)" })}
        {bent(BELLY, { fill: "#dff1fd" })}
        <path
          className="phin-flipper"
          d="M98 78c-4 11-11 19-21 24 7-8 11-15 13-24z"
          fill="var(--blue-600)"
        />
        {mood === "sleepy" ? (
          <path
            d="M122.5 45q5.5 4 11 0"
            fill="none"
            stroke="var(--blue-950)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        ) : (
          <g className="phin-eye">
            <circle
              cx="128"
              cy="44"
              r={mood === "excited" ? 6.2 : 5.5}
              fill="var(--blue-950)"
            />
            <circle
              cx="130"
              cy="42"
              r={mood === "excited" ? 2.4 : 1.9}
              fill="#fff"
            />
          </g>
        )}
        {mood === "worried" && (
          <path
            d="M121 35.5l11 3.5"
            fill="none"
            stroke="var(--blue-950)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        )}
        <ellipse
          cx="133"
          cy="55"
          rx="4.6"
          ry="2.8"
          fill="#ffb199"
          opacity={mood === "worried" ? 0.5 : 0.9}
        />
        {mood === "excited" ? (
          <path d="M145 59.5q6 8 12.5-1.5z" fill="var(--blue-950)" />
        ) : (
          <path
            d={
              mood === "worried"
                ? "M147.5 63.5q5-2.5 9.5 0"
                : mood === "sleepy"
                  ? "M148 62.5q4 1 7-1"
                  : "M147 62q6 1 10-3"
            }
            fill="none"
            stroke="var(--blue-950)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
        {mood === "excited" && (
          <g fill="#ffd166">
            <path
              className="phin-spark"
              d="M140 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
            />
            <path
              className="phin-spark"
              style={{ animationDelay: ".5s" }}
              d="M154 30l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z"
            />
          </g>
        )}
        {mood === "sleepy" && (
          <g fill="var(--blue-700)" fontSize="11" fontWeight="700">
            <text className="phin-zzz" x="138" y="30">
              z
            </text>
            <text className="phin-zzz" x="146" y="22">
              z
            </text>
          </g>
        )}
      </g>
    </svg>
  );
}

/**
 * Inline busy indicator for buttons and small rows: a one-colour dolphin
 * silhouette that follows `currentColor`, so it reads on any button tone.
 */
export function DolphinSpinner({
  size = 16,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 160 140"
      width={size}
      height={size}
      aria-hidden="true"
      className={cn("phin-mini inline-block shrink-0", className)}
    >
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .phin-mini > g{transform-origin:80px 70px;animation:phin-mini-swim .8s ease-in-out infinite}
        }
        @keyframes phin-mini-swim{0%,100%{transform:translateY(10px) rotate(-10deg)}50%{transform:translateY(-10px) rotate(10deg)}}
      `}</style>
      <g fill="currentColor">
        <path d="M92 27c0-12 7-20 18-22-5 6-5 15-1 21z" />
        <path d="M62 50C76 30 104 22 126 30c12 4 20 12 25 20 4 1 7 3 8 6-1 4-6 6-12 7-8 6-20 10-34 13-18 4-34 12-46 22-7 6-13 3-14-6-2-15 2-31 9-42z" />
        <path d="M80 52C64 58 50 74 40 92 34 102 30 108 26 114l7 5c7-7 16-14 27-19 12-6 20-13 22-24z" />
        <path d="M30 117C20 109 10 110 3 118c10 0 18 2 24 5-4 7-4 15 1 20 3-9 5-16 4-25z" />
      </g>
    </svg>
  );
}

/** Full-area loading state with the swimming mascot instead of a spinner. */
export function DolphinLoader({
  label,
  compact = false,
}: {
  label?: string;
  /** Smaller version for loading a list or panel inside a page. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const size = compact ? 96 : 132;
  const text = label ?? t("states.loading");
  return (
    <div
      role="status"
      aria-label={text}
      className={cn(
        "grid place-content-center place-items-center gap-2 text-center",
        compact ? "min-h-48 p-6" : "min-h-72 p-8",
      )}
    >
      <DolphinMascot size={size} swim />
      <svg
        viewBox="0 0 120 10"
        width={size}
        height="11"
        aria-hidden="true"
        className="-mt-3"
      >
        <path
          d="M0 5c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0"
          fill="none"
          stroke="var(--blue-200)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      <p className="m-0 text-sm font-medium text-ink-muted">{text}</p>
    </div>
  );
}
