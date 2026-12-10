import {
  memo,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  type SVGProps,
} from "react";
import { pondPerf } from "./pondPerf";
import { cn } from "@/shared/utils/cn";
import { Diamond, Gem, Shell } from "lucide-react";
import { ACCESSORY_ART } from "./pondAccessories";
import { DECOR_ART } from "./pondDecor";
import { SKIN_ART } from "./pondSkins";
import { SPECIES_ART } from "./pondSpeciesArt";
import type { PondEquipment, PondItem, PondStage } from "./pondTypes";

export type PondMood = "happy" | "excited" | "hungry" | "sleepy" | "crying";

interface Palette {
  body: string;
  dark: string;
  belly: string;
}

const SPECIES_PALETTE: Record<string, Palette> = {
  bottlenose: { body: "#6f93b8", dark: "#4b6f94", belly: "#e7f0f8" },
  irrawaddy: { body: "#9aa7b4", dark: "#6e7d8c", belly: "#e3e9ee" },
  pink: { body: "#f4a3b8", dark: "#df7895", belly: "#ffe6ee" },
  spinner: { body: "#6aabc1", dark: "#183d5f", belly: "#eef6f8" },
  hector: { body: "#a3acb4", dark: "#2b3440", belly: "#ffffff" },
  orca: { body: "#1f2937", dark: "#0f172a", belly: "#ffffff" },
};

/* Body in a 240×130 box facing right. The rear and the fluke are separate
 * segments that bend around joints hidden under the body in front of them. */
const BACK_SHADE =
  "M96 44C108 39 120 37 132 36C150 34 168 35 182 39C166 39 150 40 134 42C120 44 108 45 96 44Z";
const HIGHLIGHT =
  "M104 44C122 38 146 35 164 37C176 38 186 42 192 47C180 42 168 40 156 40C138 40 120 43 104 48Z";
const BACK_GLOSS = "M70 52C100 40 140 34 170 36C182 37 190 41 194 46";
const REAR_SHADE = "M118 38C99 42 75 53 44 62C67 56 88 50 118 42Z";
/** Babies are rounder with bigger eyes; adults are sleek. */
const PROPORTIONS: Record<PondStage, { sx: number; sy: number; eye: number }> =
  {
    baby: { sx: 0.88, sy: 1.16, eye: 1.35 },
    juvenile: { sx: 0.95, sy: 1.07, eye: 1.15 },
    adult: { sx: 1, sy: 1, eye: 1 },
    legend: { sx: 1.04, sy: 0.98, eye: 0.92 },
    ancient: { sx: 1.06, sy: 0.98, eye: 0.88 },
  };

/**
 * How a dolphin's look matures: fins and flukes grow, the eyes sharpen, and
 * the oldest dolphins carry scars, a ridged back and glowing ancient marks.
 */
const MATURITY: Record<
  PondStage,
  {
    fin: number;
    fluke: number;
    flipper: number;
    brow: number;
    blush: number;
    line: boolean;
    scars: boolean;
    ancient: boolean;
  }
> = {
  baby: {
    fin: 0.72,
    fluke: 0.86,
    flipper: 0.85,
    brow: 0,
    blush: 1,
    line: false,
    scars: false,
    ancient: false,
  },
  juvenile: {
    fin: 0.88,
    fluke: 0.94,
    flipper: 0.95,
    brow: 0,
    blush: 0.7,
    line: false,
    scars: false,
    ancient: false,
  },
  adult: {
    fin: 1.08,
    fluke: 1.06,
    flipper: 1.05,
    brow: 1,
    blush: 0.25,
    line: true,
    scars: false,
    ancient: false,
  },
  legend: {
    fin: 1.28,
    fluke: 1.16,
    flipper: 1.12,
    brow: 2,
    blush: 0,
    line: true,
    scars: true,
    ancient: false,
  },
  ancient: {
    fin: 1.42,
    fluke: 1.26,
    flipper: 1.18,
    brow: 2,
    blush: 0,
    line: true,
    scars: true,
    ancient: true,
  },
};
const around = (x: number, y: number, k: number) =>
  `translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})`;

/* -------------------------------------------------- body bending
 * Every body path is bent by the same wave, so the segments can never
 * open a gap: points ahead of x=118 stay still, the tail swings most. */
type Pt = number[];
type Seg = { cmd: string; pts: Pt };
const PATH_CACHE = new Map<string, Seg[]>();

function parsePath(d: string): Seg[] {
  const hit = PATH_CACHE.get(d);
  if (hit) return hit;
  const segs: Seg[] = [];
  for (const part of d.match(/[MCLZ][^MCLZ]*/g) ?? []) {
    segs.push({
      cmd: part[0],
      pts: (part.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number),
    });
  }
  PATH_CACHE.set(d, segs);
  return segs;
}

const JOINT = 118;
const bendAt = (x: number, phase: number, amp: number, steering = 0) => {
  const u = Math.max(0, (JOINT - x) / 110);
  return amp * u * u * Math.sin(phase - 2.4 * u) + steering * 17 * u * u;
};

function bendPath(d: string, phase: number, amp: number, steering: number) {
  return parsePath(d)
    .map(({ cmd, pts }) => {
      const out: number[] = [];
      for (let i = 0; i + 1 < pts.length; i += 2)
        out.push(
          pts[i],
          +(pts[i + 1] + bendAt(pts[i], phase, amp, steering)).toFixed(2),
        );
      return cmd + out.join(" ");
    })
    .join("");
}

/** One clock for every swimming dolphin on the page. */
const tickers = new Set<(dt: number) => void>();
let clockStarted = false;
let clockFrame = 0;
let clockWatchdog = 0;
function startClock() {
  if (clockStarted || typeof window === "undefined") return;
  clockStarted = true;
  let last = performance.now();
  const run = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (dt > 0) tickers.forEach((tick) => tick(dt));
  };
  const loop = (now: number) => {
    run(now);
    clockFrame = requestAnimationFrame(loop);
  };
  clockFrame = requestAnimationFrame(loop);
  clockWatchdog = window.setInterval(() => {
    const now = performance.now();
    if (!document.hidden && now - last > 120) run(now);
  }, 60);
}

function useSwimBend(
  svg: RefObject<SVGSVGElement | null>,
  active: boolean,
  tempo?: { current: number },
  speciesBeat = 1,
  steering?: { current: number },
) {
  useEffect(() => {
    const el = svg.current;
    if (
      !active ||
      !el ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const paths = Array.from(
      el.querySelectorAll<SVGPathElement>("[data-bend]"),
    ).map((node) => ({
      node,
      d: node.getAttribute("data-bend")!,
    }));
    const groups = Array.from(
      el.querySelectorAll<SVGGElement>("[data-bend-at]"),
    ).map((node) => ({
      node,
      x: Number(node.getAttribute("data-bend-at")),
    }));
    let phase = Math.random() * 6;
    // Reshaping the body is the costly part. Skip it while this dolphin is off
    // screen, and draw it at 30 frames a second on slow machines.
    let onScreen = true;
    let since = 0;
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
    });
    observer.observe(el);
    const tick = (dt: number) => {
      const hz = (tempo?.current ?? 1) * speciesBeat;
      phase += dt * hz * Math.PI * 2;
      if (!onScreen) return;
      since += dt;
      if (pondPerf.lite && since < 1 / 30) return;
      since = 0;
      const amp = 7 + Math.min(hz, 2.5) * 2.4;
      for (const p of paths)
        p.node.setAttribute(
          "d",
          bendPath(p.d, phase, amp, steering?.current ?? 0),
        );
      for (const g of groups) {
        const dy = bendAt(g.x, phase, amp, steering?.current ?? 0);
        const slope =
          (bendAt(g.x - 4, phase, amp, steering?.current ?? 0) -
            bendAt(g.x + 4, phase, amp, steering?.current ?? 0)) /
          8;
        g.node.setAttribute(
          "transform",
          `translate(0 ${dy.toFixed(2)}) rotate(${((-Math.atan(slope) * 180) / Math.PI).toFixed(2)} ${g.x} 67)`,
        );
      }
    };
    tickers.add(tick);
    startClock();
    return () => {
      observer.disconnect();
      tickers.delete(tick);
      if (tickers.size === 0) {
        cancelAnimationFrame(clockFrame);
        window.clearInterval(clockWatchdog);
        clockStarted = false;
      }
    };
  }, [svg, active, tempo, speciesBeat, steering]);
}

/** Species patterns as plain paths so they bend with the body. */
const MARKINGS: Record<
  string,
  { d: string; fill: string; opacity?: number; rear?: boolean }[]
> = {
  orca: [
    {
      d: "M100 43C108 40 118 39 124 40C118 44 108 45 100 45Z",
      fill: "#94a3b8",
      opacity: 0.7,
    },
    {
      d: "M90 90C76 85 62 78 50 72C62 79 76 86 94 91Z",
      fill: "#fff",
      rear: true,
    },
  ],
  spinner: [
    {
      d: "M92 58C122 47 150 45 181 51L195 61C159 58 124 64 92 71Z",
      fill: "#9db7f2",
      opacity: 0.75,
    },
    {
      d: "M44 66C64 63 84 62 104 62C84 64.6 64 67.6 44 69Z",
      fill: "#9db7f2",
      opacity: 0.75,
      rear: true,
    },
  ],
  hector: [
    {
      d: "M95 69C115 57 139 57 158 66L151 85C131 94 109 92 94 84Z",
      fill: "#f8fcff",
    },
    {
      d: "M177 40C190 45 195 56 207 63L210 70L190 77C180 68 177 55 177 40Z",
      fill: "#2b3440",
    },
  ],
};

/** A dolphin of any species and stage, in its skin and wearing its equipment. */
export const PondDolphin = memo(function PondDolphin({
  species,
  equipment,
  stage = "adult",
  width = 200,
  swim = false,
  tempo,
  steering,
  mood = "happy",
  crop = "full",
  lit = true,
  className,
  style,
  title,
}: {
  species: string;
  equipment: PondEquipment;
  stage?: PondStage;
  width?: number;
  swim?: boolean;
  /** Tail beats per second, read every frame while swimming. */
  tempo?: { current: number };
  /** Gradual tail/body curve while the pond dolphin changes direction. */
  steering?: { current: number };
  mood?: PondMood;
  /** Zoom on the part an item sits on, for shop cards. */
  crop?: "full" | "head" | "body";
  /** Soft 3D lighting over the body and everything it wears. */
  lit?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const shape = SPECIES_ART[species] ?? SPECIES_ART.bottlenose;
  useSwimBend(svgRef, swim, tempo, shape.beat, steering);
  const skin =
    equipment.skin !== "ocean" ? SKIN_ART[equipment.skin] : undefined;
  const base = SPECIES_PALETTE[species] ?? SPECIES_PALETTE.bottlenose;
  const palette: Palette = skin ?? base;
  const front = shape.front;
  const belly = shape.belly;
  const mouth =
    mood === "crying"
      ? shape.blunt
        ? `M${shape.eyeX + 1} ${shape.eyeY + 17}Q${shape.eyeX + 15} ${shape.eyeY + 9} ${shape.eyeX + 25} ${shape.eyeY + 14}`
        : `M${shape.eyeX + 15} ${shape.eyeY + 16}Q${shape.eyeX + 27} ${shape.eyeY + 9} ${shape.eyeX + 38} ${shape.eyeY + 12}`
      : shape.mouth;
  const headTransform = `translate(${shape.eyeX - 181} ${shape.eyeY - 53})`;
  const p = PROPORTIONS[stage];
  const grown = MATURITY[stage] ?? MATURITY.adult;
  const eyeR = 4.6 * p.eye * shape.eye;
  const wear = [
    equipment.back,
    equipment.neck,
    equipment.glasses,
    equipment.hat,
  ].filter((key): key is string => Boolean(key));
  const viewBox =
    crop === "head"
      ? "136 -14 104 104"
      : crop === "body"
        ? "58 -12 170 124"
        : "0 -28 250 166";
  const [, , vw, vh] = viewBox.split(" ").map(Number);
  const glow = skin?.glow;
  // Countershading: darker back, lighter flanks; skins bring their own gradient.
  const stops =
    skin?.gradient ??
    (skin
      ? [skin.body, skin.body]
      : [palette.dark, palette.body, palette.body]);
  const fill = `url(#${uid}g)`;
  const marks = skin ? [] : (MARKINGS[species] ?? []);
  const bent = (d: string, props: SVGProps<SVGPathElement>, key?: string) => (
    <path key={key} d={d} data-bend={d} {...props} />
  );

  return (
    <svg
      ref={svgRef}
      viewBox={viewBox}
      width={width}
      height={(width * vh) / vw}
      overflow="visible"
      className={cn(
        "pond-dolphin",
        swim && "pond-dolphin--swim",
        skin?.mythic && "pond-dolphin--mythic",
        className,
      )}
      style={{
        color: palette.dark,
        ...(glow ? { ["--pd-glow" as string]: glow } : {}),
        ...style,
      }}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient
          id={`${uid}g`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="34"
          x2="0"
          y2="93"
        >
          {stops.map((color, i) => (
            <stop
              key={`${color}${i}`}
              offset={
                stops.length === 3 && !skin
                  ? [0, 0.42, 1][i]
                  : i / (stops.length - 1)
              }
              stopColor={color}
            />
          ))}
        </linearGradient>
        <linearGradient
          id={`${uid}b`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="66"
          x2="0"
          y2="86"
        >
          <stop offset="0" stopColor={palette.belly} stopOpacity=".2" />
          <stop offset=".55" stopColor={palette.belly} />
        </linearGradient>
        <linearGradient id={`${uid}d`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={palette.dark} />
          <stop offset="1" stopColor={palette.body} />
        </linearGradient>
        <clipPath id={`${uid}f`}>
          <path d={front} />
        </clipPath>
        <clipPath id={`${uid}r`}>{bent(shape.rear, {})}</clipPath>
        <clipPath id={`${uid}c`}>
          {bent(shape.rear, {})}
          {bent(front, {})}
        </clipPath>
        <linearGradient
          id={`${uid}o`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="58"
          x2="0"
          y2="93"
        >
          <stop offset="0" stopColor="#0b1a2e" stopOpacity="0" />
          <stop offset="1" stopColor="#0b1a2e" stopOpacity=".22" />
        </linearGradient>
        <radialGradient
          id={`${uid}m`}
          cx="176"
          cy="44"
          r="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#dff9ff" stopOpacity=".14" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <filter id={`${uid}s`} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
        <linearGradient
          id={`${uid}volume`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="33"
          x2="0"
          y2="94"
        >
          <stop offset="0" stopColor="#061f38" stopOpacity=".22" />
          <stop offset=".24" stopColor="#e3faff" stopOpacity=".28" />
          <stop offset=".48" stopColor="#c4eff8" stopOpacity=".08" />
          <stop offset=".72" stopColor="#082c49" stopOpacity=".06" />
          <stop offset="1" stopColor="#061b32" stopOpacity=".38" />
        </linearGradient>
        <radialGradient
          id={`${uid}flank`}
          gradientUnits="userSpaceOnUse"
          cx="138"
          cy="61"
          r="74"
          gradientTransform="translate(0 31) scale(1 .5)"
        >
          <stop offset="0" stopColor="#d7f7ff" stopOpacity=".18" />
          <stop offset="1" stopColor="#d7f7ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g
        transform={`translate(125 64) scale(${p.sx * shape.sx} ${p.sy * shape.sy}) translate(-125 -64)`}
      >
        {wear.map((key) => (
          <g
            key={key}
            transform={
              key === equipment.hat || key === equipment.glasses
                ? headTransform
                : undefined
            }
          >
            {ACCESSORY_ART[key]?.behind}
          </g>
        ))}
        <g transform={around(40, 69, grown.fluke)}>
          {bent(shape.fluke, { fill: `url(#${uid}d)` })}
        </g>
        <g data-bend-at="28">{skin?.fluke}</g>
        {bent(shape.rear, { fill })}
        <g clipPath={`url(#${uid}r)`}>
          {bent(REAR_SHADE, { fill: palette.dark, opacity: 0.3 })}
        </g>
        {marks
          .filter((m) => m.rear)
          .map((m) => bent(m.d, { fill: m.fill, opacity: m.opacity }, m.d))}
        <g clipPath={`url(#${uid}r)`}>
          <g data-bend-at="72">{skin?.rear}</g>
        </g>
        <g transform={around(128, 41, grown.fin)}>
          <path d={shape.fin} fill={`url(#${uid}d)`} />
          {skin?.fin}
          {grown.scars && (
            <path
              d="M121 24l3 3-1 3"
              stroke="#fff"
              strokeWidth="1.2"
              fill="none"
              opacity=".45"
              strokeLinecap="round"
            />
          )}
        </g>
        {grown.ancient && (
          <path
            d="M100 41l4-6 3 5 4-7 3 6 4-7 3 6M146 33l4-5 3 5 4-5 3 5"
            fill="none"
            stroke={palette.dark}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        )}
        <path
          d="M146 78C145 88 138 96 130 99C133 88 136 81 138 76Z"
          fill={palette.dark}
          opacity=".65"
        />
        {bent(front, { fill })}
        <rect
          x="0"
          y="30"
          width="240"
          height="70"
          fill={`url(#${uid}o)`}
          clipPath={`url(#${uid}c)`}
        />
        {bent(belly, { fill: `url(#${uid}b)` })}
        <path
          d={BACK_SHADE}
          fill={palette.dark}
          opacity=".25"
          clipPath={`url(#${uid}f)`}
        />
        <path d={front} fill={`url(#${uid}m)`} />
        {marks
          .filter((m) => !m.rear)
          .map((m) => (
            <path
              key={m.d}
              d={m.d}
              fill={m.fill}
              opacity={m.opacity}
              clipPath={`url(#${uid}f)`}
            />
          ))}
        {species === "orca" && !skin && (
          <ellipse
            cx="167"
            cy="47"
            rx="14"
            ry="6.5"
            fill="#fff"
            transform="rotate(-10 168 45)"
          />
        )}
        <g clipPath={`url(#${uid}f)`}>{skin?.front}</g>
        {lit && (
          <g clipPath={`url(#${uid}c)`} pointerEvents="none">
            <rect
              x="0"
              y="30"
              width="240"
              height="70"
              fill={`url(#${uid}volume)`}
            />
            <rect
              x="0"
              y="30"
              width="240"
              height="70"
              fill={`url(#${uid}flank)`}
            />
          </g>
        )}
        <path
          d={HIGHLIGHT}
          fill="#e7faff"
          opacity=".1"
          clipPath={`url(#${uid}f)`}
        />
        <g clipPath={`url(#${uid}c)`}>
          {bent(BACK_GLOSS, {
            stroke: "#fff",
            strokeWidth: 3,
            fill: "none",
            opacity: 0.16,
            strokeLinecap: "round",
            filter: `url(#${uid}s)`,
          })}
        </g>
        {!shape.blunt && (
          <path
            d="M195.6 48.6C199 53.4 202.6 56.4 207 57.8"
            stroke={palette.dark}
            strokeWidth="1.1"
            fill="none"
            opacity=".45"
            strokeLinecap="round"
          />
        )}
        <ellipse
          cx="167"
          cy="35.2"
          rx="2.2"
          ry=".9"
          fill={palette.dark}
          opacity=".55"
        />
        {grown.line && (
          <path
            d="M108 64C130 59 156 58 186 61"
            stroke={palette.dark}
            strokeWidth="1.4"
            fill="none"
            opacity=".18"
            strokeLinecap="round"
            clipPath={`url(#${uid}f)`}
          />
        )}
        {grown.scars && (
          <g
            stroke="#fff"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity=".5"
            clipPath={`url(#${uid}f)`}
          >
            <path d="M138 48l11 7M142 45l10 7" />
            <path d="M118 70l8 3" />
          </g>
        )}
        {grown.ancient && (
          <g
            className="pd-pulse"
            stroke="#67e8f9"
            strokeWidth="1.4"
            fill="none"
            strokeLinecap="round"
            clipPath={`url(#${uid}c)`}
          >
            <path d="M112 54c4-4 9-4 12 0s8 4 12 0M150 52c3 3 7 3 10 0" />
            <circle cx="132" cy="66" r="3.2" />
            <path d="M70 62c5-2 9-2 13 1M60 66l6-2" />
          </g>
        )}
        <g transform={around(150, 80, grown.flipper)}>
          <path
            className="pd-flipper"
            d={shape.flipper}
            fill={`url(#${uid}d)`}
          />
        </g>
        {mood === "excited" ? (
          <path d={shape.openMouth} fill="#0b2545" />
        ) : (
          <path
            d={mouth}
            fill="none"
            stroke="#0b2545"
            strokeOpacity=".75"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        )}
        <ellipse
          cx="190"
          cy="63"
          rx="4"
          ry="2.3"
          fill="#ffb199"
          opacity={(mood === "hungry" ? 0.2 : 0.45) * grown.blush}
        />
        {mood === "sleepy" || mood === "crying" ? (
          <path
            transform={headTransform}
            d={
              mood === "crying"
                ? "M175 55Q180.5 49.5 187 55M173 46Q178 44 183 45"
                : "M176 54Q181 57.6 186 54"
            }
            fill="none"
            stroke="#0b2545"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <g className="pd-eye" transform={headTransform}>
            <circle
              cx="181"
              cy="53"
              r={eyeR + 1.2}
              fill={palette.dark}
              opacity=".35"
            />
            <circle
              cx="181"
              cy="53"
              r={mood === "excited" ? eyeR * 1.1 : eyeR}
              fill="#0b1a2e"
            />
            {skin?.eye && (
              <circle
                cx="181"
                cy="53"
                r={eyeR * 0.62}
                fill={skin.eye}
                className="pd-pulse"
              />
            )}
            <circle
              cx={181 + eyeR * 0.34}
              cy={53 - eyeR * 0.34}
              r={eyeR * 0.32}
              fill="#fff"
            />
            <circle
              cx={181 - eyeR * 0.3}
              cy={53 + eyeR * 0.36}
              r={eyeR * 0.14}
              fill="#fff"
              opacity=".7"
            />
          </g>
        )}
        {grown.brow > 0 &&
          mood !== "sleepy" &&
          mood !== "hungry" &&
          mood !== "crying" && (
            <path
              transform={headTransform}
              d={
                grown.brow > 1
                  ? "M173.5 45.2L188 48.4"
                  : "M175 46.4C178 45.2 183 45.6 187 47.4"
              }
              stroke="#0b2545"
              strokeWidth={grown.brow > 1 ? 2.4 : 1.6}
              strokeLinecap="round"
              fill="none"
              opacity={grown.brow > 1 ? 0.85 : 0.55}
            />
          )}
        {mood === "hungry" && (
          <>
            <path
              d="M175 44.4L186 46.4"
              stroke="#0b2545"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path d="M166 40c-2 3-2 5 0 6 2-1 2-3 0-6z" fill="#7dd3fc" />
          </>
        )}
        {mood === "crying" && (
          <g className="pd-crying" transform={headTransform} aria-hidden="true">
            <path
              className="pd-tear"
              d="M177 57C176 60 173 64 174 67C175 70 180 70 181 67C182 64 179 60 177 57Z"
              fill="#83dcff"
              stroke="#d1f6ff"
              strokeWidth=".7"
            />
            <path
              className="pd-tear pd-tear--second"
              d="M185 57C184 60 182 63 183 65C184 67 188 67 189 65C190 63 187 60 185 57Z"
              fill="#83dcff"
              stroke="#d1f6ff"
              strokeWidth=".7"
            />
          </g>
        )}
        {mood === "excited" && (
          <g fill="#ffd166">
            <path
              className="pd-twinkle"
              d="M200 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
            />
            <path
              className="pd-twinkle"
              style={{ animationDelay: ".5s" }}
              d="M214 42l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z"
            />
          </g>
        )}
        {mood === "sleepy" && (
          <g fill="#1e3a8a" fontSize="11" fontWeight="700">
            <text className="pd-zzz" x="190" y="38">
              z
            </text>
            <text
              className="pd-zzz"
              x="198"
              y="30"
              style={{ animationDelay: "1.4s" }}
            >
              z
            </text>
          </g>
        )}
        {skin?.top}
        {wear.map((key) => (
          <g
            key={key}
            transform={
              key === equipment.hat || key === equipment.glasses
                ? headTransform
                : undefined
            }
          >
            {ACCESSORY_ART[key]?.front}
          </g>
        ))}
      </g>
    </svg>
  );
});

/** Motion for the dolphin art; the pond page injects it once. */
export const POND_ART_CSS = `
.pond-dolphin .pd-flipper{transform-origin:150px 81px}
.pond-dolphin .pd-eye{transform-origin:181px 53px}
.pond-dolphin .pd-twinkle,.pond-dolphin .pd-zzz{transform-box:fill-box;transform-origin:center}
.pond-dolphin[style*="--pd-glow"]{filter:drop-shadow(0 0 5px var(--pd-glow))}
@media (prefers-reduced-motion:no-preference){
  .pond-dolphin--swim .pd-flipper{animation:pd-paddle 1.8s ease-in-out infinite}
  .pond-dolphin .pd-eye{animation:pd-blink 4.6s infinite}
  .pond-dolphin .pd-tear{animation:pd-cry 1.8s ease-in infinite}
  .pond-dolphin .pd-tear--second{animation-delay:.65s}
  .pond-dolphin .pd-twinkle{animation:pd-twinkle 1.8s ease-in-out infinite}
  .pond-dolphin .pd-pulse{animation:pd-pulse 1.6s ease-in-out infinite}
  .pond-dolphin .pd-zap{animation:pd-zap 2.2s steps(1) infinite}
  .pond-dolphin .pd-sheen{animation:pd-sheen 3.6s ease-in-out infinite}
  .pond-dolphin .pd-whisker{transform-origin:200px 68px;animation:pd-whisker 2.4s ease-in-out infinite alternate}
  .pond-dolphin .pd-zzz{animation:pd-zzz 2.8s ease-out infinite}
  .pond-dolphin .pond-flame{transform-origin:137px 26px;animation:pd-flame .18s ease-in-out infinite alternate}
  .pond-dolphin--mythic{animation:pd-aura 2.4s ease-in-out infinite}
}
@keyframes pd-paddle{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(12deg)}}
@keyframes pd-cry{0%{transform:translateY(-1px) scale(.8);opacity:.3}20%{opacity:1}100%{transform:translateY(17px) scale(.8);opacity:0}}
@keyframes pd-blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes pd-twinkle{0%,100%{opacity:.25;transform:scale(.7)}50%{opacity:1;transform:scale(1.2)}}
@keyframes pd-pulse{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes pd-zap{0%,100%{opacity:.25}8%{opacity:1}12%{opacity:.4}16%{opacity:1}40%{opacity:.6}}
@keyframes pd-sheen{0%{transform:translateX(-60px)}60%,100%{transform:translateX(220px)}}
@keyframes pd-whisker{from{transform:rotate(-6deg)}to{transform:rotate(8deg)}}
@keyframes pd-zzz{0%{opacity:0;transform:translate(0,0) scale(.7)}30%{opacity:1}100%{opacity:0;transform:translate(8px,-18px) scale(1.1)}}
@keyframes pd-flame{from{transform:scaleX(.8)}to{transform:scaleX(1.15)}}
@keyframes pd-aura{0%,100%{filter:drop-shadow(0 0 4px var(--pd-glow))}50%{filter:drop-shadow(0 0 14px var(--pd-glow)) drop-shadow(0 0 4px #fff)}}
.pond-rays{background:repeating-conic-gradient(from 0deg,rgba(255,255,255,.35) 0deg 8deg,transparent 8deg 24deg)}
@media (prefers-reduced-motion:no-preference){.pond-rays{animation:pond-rays 14s linear infinite}}
@keyframes pond-rays{to{transform:rotate(360deg)}}
`;

const FOOD_ART: Record<string, ReactNode> = {
  fish_snack: (
    <>
      <path d="M14 32c8-10 24-12 34 0-10 12-26 10-34 0z" fill="#7dd3fc" />
      <path d="M48 32l10-8v16z" fill="#38bdf8" />
      <circle cx="22" cy="30" r="2" fill="#0c4a6e" />
    </>
  ),
  shrimp: (
    <>
      <path
        d="M44 18c-14-4-28 4-28 18 0 8 6 14 14 14"
        fill="none"
        stroke="#fb923c"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <path d="M30 50l-8 6 10 0z" fill="#f97316" />
      <path d="M44 18l8-8M44 20l12-4" stroke="#ea580c" strokeWidth="1.6" />
      <circle cx="42" cy="20" r="1.6" fill="#7c2d12" />
    </>
  ),
  squid: (
    <>
      <path d="M32 8c10 6 12 18 10 28H22c-2-10 0-22 10-28z" fill="#f9a8d4" />
      <path
        d="M24 36c-2 8-6 12-8 18M30 36c0 8-2 14-4 20M34 36c0 8 2 14 4 20M40 36c2 8 6 12 8 18"
        stroke="#f472b6"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="28" cy="28" r="2" fill="#831843" />
      <circle cx="36" cy="28" r="2" fill="#831843" />
    </>
  ),
  golden_fish: (
    <>
      <path d="M12 32c8-12 26-14 36 0-10 14-28 12-36 0z" fill="#facc15" />
      <path d="M48 32l12-10v20z" fill="#eab308" />
      <path d="M24 22l4-8 4 8" fill="#fde047" />
      <circle cx="21" cy="30" r="2" fill="#713f12" />
      <path
        d="M52 12l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z"
        fill="#fff"
      />
    </>
  ),
};

export function FoodIcon({
  itemKey,
  size = 56,
}: {
  itemKey: string;
  size?: number;
}) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      {FOOD_ART[itemKey]}
    </svg>
  );
}

const HEART =
  "M0 6C-5-1-9-2-8.6-5.6C-8-9-3-9.4 0-5.4C3-9.4 8-9 8.6-5.6C9-2 5-1 0 6Z";
const STAR =
  "M0-8L2.3-3.1L7.6-2.5L3.7 1.1L4.7 6.5L0 3.8L-4.7 6.5L-3.7 1.1L-7.6-2.5L-2.3-3.1Z";
const PETAL = "M0-8C5-4 5 4 0 8C-5 4-5-4 0-8Z";

/** One particle of a trail effect, drawn around (0,0). */
export function EffectParticle({ effect }: { effect: string }) {
  switch (effect) {
    case "heart_trail":
      return <path d={HEART} fill="#fb7185" />;
    case "star_trail":
      return <path d={STAR} fill="#fde047" stroke="#f59e0b" strokeWidth="1" />;
    case "lotus_trail":
      return <path d={PETAL} fill="#f9a8d4" stroke="#fff" strokeWidth="1" />;
    case "rainbow_trail":
      return <circle r="6" fill="url(#pond-rainbow)" />;
    default:
      return (
        <>
          <circle
            r="6"
            fill="#e0f2fe"
            fillOpacity=".35"
            stroke="#fff"
            strokeWidth="1.4"
          />
          <circle cx="-2" cy="-2" r="1.6" fill="#fff" />
        </>
      );
  }
}

export function EffectIcon({ effect }: { effect: string }) {
  return (
    <svg viewBox="0 0 96 48" width={110} height={55} aria-hidden>
      <defs>
        <linearGradient id="pond-rainbow" x1="0" x2="1">
          <stop offset="0" stopColor="#f87171" />
          <stop offset=".25" stopColor="#facc15" />
          <stop offset=".5" stopColor="#4ade80" />
          <stop offset=".75" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      {effect === "rainbow_trail" && (
        <path
          d="M6 34C26 10 60 8 90 24"
          stroke="url(#pond-rainbow)"
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          opacity=".85"
        />
      )}
      {[
        [16, 30, 0.7],
        [40, 20, 1],
        [66, 26, 1.25],
      ].map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <EffectParticle effect={effect} />
        </g>
      ))}
    </svg>
  );
}

/** A decoration or companion, drawn to a given height. */
export const DecorPiece = memo(function DecorPiece({
  itemKey,
  height,
  className,
  style,
}: {
  itemKey: string;
  height: number;
  className?: string;
  style?: CSSProperties;
}) {
  const art = DECOR_ART[itemKey];
  if (!art) return null;
  const scale = Math.min(height / art.h, (height * 2.2) / art.w);
  return (
    <svg
      viewBox={`0 0 ${art.w} ${art.h}`}
      width={art.w * scale}
      height={art.h * scale}
      overflow="visible"
      className={cn("pond-decor", className)}
      style={style}
      aria-hidden
    >
      {art.art}
    </svg>
  );
});

/** Close look at an item, worn by the student's dolphin when it is wearable. */
export const ItemPreview = memo(function ItemPreview({
  item,
  species,
  equipment,
  width = 120,
}: {
  item: PondItem;
  species: string;
  equipment: PondEquipment;
  width?: number;
}) {
  if (item.category === "material") {
    const Icon =
      item.key === "sea_pearl"
        ? Shell
        : item.key === "reef_crystal"
          ? Diamond
          : Gem;
    return (
      <Icon
        aria-hidden
        style={{ width: width * 0.5, height: width * 0.5 }}
        className={
          item.key === "ocean_core"
            ? "text-amber-600"
            : item.key === "reef_crystal"
              ? "text-cyan-600"
              : "text-sky-600"
        }
      />
    );
  }
  if (item.category === "food")
    return <FoodIcon itemKey={item.key} size={width * 0.55} />;
  if (item.category === "effect") return <EffectIcon effect={item.key} />;
  if (item.category === "decor")
    return <DecorPiece itemKey={item.key} height={width * 0.62} />;
  if (item.category === "background")
    return (
      <div
        className="relative overflow-hidden rounded-xl"
        style={{ width, height: width * 0.56 }}
      >
        <PondScenery background={item.key} compact />
      </div>
    );
  const bare: PondEquipment = {
    hat: null,
    glasses: null,
    neck: null,
    back: null,
    skin: item.category === "skin" ? item.key : equipment.skin,
    background: equipment.background,
    effect: null,
    decor: [],
  };
  if (item.category !== "skin") bare[item.category] = item.key;
  const crop =
    item.category === "skin"
      ? "full"
      : item.category === "back"
        ? "body"
        : "head";
  return (
    <PondDolphin
      species={species}
      equipment={bare}
      width={item.category === "skin" ? width * 1.25 : width}
      crop={crop}
    />
  );
});

const SCENE_BASE: Record<string, string> = {
  lagoon:
    "linear-gradient(180deg,#bfeaff 0%,#bfeaff 22%,#5cc8e6 22%,#2a9fd0 70%,#1b7fb5 100%)",
  coral_reef: "linear-gradient(180deg,#61c3f0 0%,#2b8fd6 55%,#1d6fb8 100%)",
  sunset_beach:
    "linear-gradient(180deg,#ffd6a5 0%,#ffb38a 14%,#ff8f8f 26%,#4fb3d9 26%,#2585c2 72%,#1a6aa6 100%)",
  deep_sea: "linear-gradient(180deg,#123e73 0%,#0c2a52 50%,#071a36 100%)",
  arctic:
    "linear-gradient(180deg,#eef7ff 0%,#eef7ff 20%,#9fd4f2 20%,#5aa9d8 70%,#3b88bf 100%)",
  ha_long_bay:
    "linear-gradient(180deg,#e3efe9 0%,#cfe3dc 26%,#5fb1b0 26%,#3a8f98 70%,#2b737f 100%)",
  aurora:
    "linear-gradient(180deg,#0b1d3a 0%,#132d57 26%,#1b5a86 26%,#174a74 70%,#0f3558 100%)",
};

/** Painted backdrop for each pond background item. */
export const PondScenery = memo(function PondScenery({
  background,
  compact = false,
}: {
  background: string;
  compact?: boolean;
}) {
  const motion = compact ? "" : "pond-drift";
  return (
    <div
      className="absolute inset-0"
      style={{ background: SCENE_BASE[background] ?? SCENE_BASE.lagoon }}
      aria-hidden
    >
      <svg
        viewBox="0 0 1200 420"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        {background === "lagoon" && (
          <>
            <circle cx="1040" cy="44" r="30" fill="#fff6c9" />
            <g fill="#fff" opacity=".9" className={motion}>
              <ellipse cx="180" cy="50" rx="46" ry="12" />
              <ellipse cx="220" cy="42" rx="30" ry="12" />
              <ellipse cx="640" cy="34" rx="38" ry="10" />
            </g>
            <path d="M0 360q300-40 600 0t600 0v60H0z" fill="#f3d9a4" />
            <g fill="#1f9d6b">
              <path d="M90 372c-8-40 6-70 0-110 14 30 20 70 10 110z" />
              <path d="M110 374c4-30 22-50 24-80 4 34-6 60-14 82z" />
              <path d="M1090 368c-6-34 4-60 0-92 12 26 16 58 8 92z" />
            </g>
            <g fill="#fff" opacity=".18">
              <path d="M300 92l60 0-120 330h-60z" />
              <path d="M760 92l40 0-80 330h-50z" />
            </g>
          </>
        )}
        {background === "coral_reef" && (
          <>
            <path d="M0 370q300-30 600 0t600 0v50H0z" fill="#f1cf94" />
            <g>
              <path
                d="M70 380c-10-50 10-90 30-120-6 40 6 70-4 120z"
                fill="#ff7aa2"
              />
              <path
                d="M120 380c0-40-30-60-20-100 20 20 34 60 34 100z"
                fill="#ffb347"
              />
              <circle cx="190" cy="360" r="26" fill="#ff8fab" />
              <path
                d="M980 382c-6-60 30-90 30-130 14 40 0 90-6 130z"
                fill="#ff7aa2"
              />
              <path
                d="M1060 382c4-46 40-60 50-96 6 40-20 74-34 96z"
                fill="#a78bfa"
              />
              <circle cx="900" cy="368" r="20" fill="#ffb347" />
            </g>
            <g className={motion} fill="#ffd166">
              <path d="M420 150c10-8 24-8 30 0-6 8-20 8-30 0zm30 0l10-6v12z" />
              <path d="M470 176c8-6 18-6 24 0-6 6-16 6-24 0zm24 0l8-5v10z" />
              <path
                d="M760 120c10-8 24-8 30 0-6 8-20 8-30 0zm30 0l10-6v12z"
                fill="#ff8fab"
              />
            </g>
          </>
        )}
        {background === "sunset_beach" && (
          <>
            <circle cx="600" cy="112" r="56" fill="#ffe08a" />
            <rect
              x="0"
              y="108"
              width="1200"
              height="8"
              fill="#ffe08a"
              opacity=".5"
            />
            <path d="M0 380q300-26 600 0t600 0v40H0z" fill="#f6c88f" />
            <g fill="#3a2a4a" opacity=".55">
              <path d="M140 108c4-30 8-50 6-74l4 0c2 24-2 44-6 74z" />
              <path d="M146 34c-20 2-34 10-40 18 14-6 26-8 40-8 14 0 26 2 40 8-6-8-20-16-40-18z" />
            </g>
          </>
        )}
        {background === "deep_sea" && (
          <>
            <g fill="#7dd3fc" className={motion}>
              {[120, 260, 410, 560, 700, 860, 980, 1110].map((x, i) => (
                <circle
                  key={x}
                  cx={x}
                  cy={60 + ((i * 97) % 300)}
                  r={1.6 + (i % 3)}
                  opacity=".6"
                />
              ))}
            </g>
            <g className={motion}>
              <path d="M860 120c0-26 52-26 52 0z" fill="#f0abfc" opacity=".8" />
              <path
                d="M866 120c0 20 4 34-2 50M880 120c0 24 4 40-2 58M894 120c0 22 6 36 0 52M906 120c2 18 4 30-2 44"
                stroke="#f0abfc"
                strokeWidth="2.4"
                fill="none"
                opacity=".7"
              />
            </g>
            <path d="M0 390q400-30 800 0t400 0v30H0z" fill="#0a2343" />
          </>
        )}
        {background === "arctic" && (
          <>
            <path d="M0 84h220l-20 16H30z" fill="#fff" />
            <path d="M780 84h300l-30 18H820z" fill="#fff" />
            <path d="M30 100l170 0-60 90z" fill="#d6eefc" opacity=".8" />
            <path d="M820 102h230l-110 120z" fill="#d6eefc" opacity=".7" />
            <g fill="#fff" className={motion}>
              {[80, 300, 520, 690, 950, 1120].map((x, i) => (
                <circle key={x} cx={x} cy={20 + ((i * 23) % 60)} r="3" />
              ))}
            </g>
          </>
        )}
        {background === "ha_long_bay" && (
          <>
            <g fill="#7f9c8f">
              <path d="M60 110c0-40 20-70 40-74 16 10 18 40 20 74z" />
              <path d="M180 110c4-30 10-54 26-58 10 14 16 34 16 58z" />
              <path d="M820 110c2-50 24-80 44-84 18 18 22 50 20 84z" />
              <path d="M950 110c0-26 12-44 24-46 10 12 14 28 14 46z" />
            </g>
            <g fill="#a9c1b6">
              <path d="M300 110c2-24 12-42 22-44 10 10 12 26 12 44z" />
              <path d="M1060 110c4-34 18-56 32-58 12 14 14 36 12 58z" />
            </g>
            <g className={motion}>
              <path d="M560 106h70l-10 10h-50z" fill="#8b5a2b" />
              <path d="M596 106V60l26 40z" fill="#c2410c" />
              <path d="M594 106V68l-20 34z" fill="#ea580c" />
            </g>
          </>
        )}
        {background === "aurora" && (
          <>
            <path
              d="M0 60q300-60 600 0t600-20"
              stroke="#4ade80"
              strokeWidth="26"
              fill="none"
              opacity=".45"
              className={motion}
            />
            <path
              d="M0 80q300-40 600 10t600-30"
              stroke="#a78bfa"
              strokeWidth="18"
              fill="none"
              opacity=".4"
            />
            <g fill="#fff">
              {[90, 240, 410, 690, 880, 1060].map((x, i) => (
                <circle key={x} cx={x} cy={14 + ((i * 17) % 40)} r="1.6" />
              ))}
            </g>
          </>
        )}
      </svg>
    </div>
  );
});

const FRAME: Record<string, string> = {
  common: "bg-surface-muted/75",
  rare: "bg-sky-500/12 ring-1 ring-inset ring-sky-500/20",
  epic: "bg-cyan-500/14 ring-1 ring-inset ring-cyan-500/25",
  legendary: "bg-amber-500/14 ring-1 ring-inset ring-amber-500/25",
  mythic:
    "bg-[radial-gradient(circle_at_50%_35%,#7f1d1d_0%,#78350f_55%,#0f172a_100%)]",
};

/** Background behind an item preview; mythic items get a dark stage. */
export const RarityHalo = memo(function RarityHalo({
  rarity,
  children,
  tall = false,
}: {
  rarity: string;
  children: ReactNode;
  tall?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative grid place-items-center overflow-hidden rounded-2xl",
        tall ? "h-24" : "h-16",
        FRAME[rarity] ?? FRAME.common,
      )}
    >
      {(rarity === "legendary" || rarity === "mythic") && (
        <span
          aria-hidden
          className="pond-rays pointer-events-none absolute inset-[-40%]"
        />
      )}
      <span className="relative">{children}</span>
    </div>
  );
});
