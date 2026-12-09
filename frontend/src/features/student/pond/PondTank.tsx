import {
  memo,
  useCallback,
  useSyncExternalStore,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DecorPiece,
  EffectParticle,
  FoodIcon,
  PondDolphin,
  PondScenery,
  type PondMood,
} from "./PondArt";
import { SURFACE, SWIMMERS, swimWidth, STAGE_ORDER } from "./pondCatalog";
import { resolvePointerSwimTarget, waterDepth } from "./pondMotion";
import { createFrameMonitor, pondPerf } from "./pondPerf";
import type { PondEquipment, PondStage } from "./pondTypes";

export interface FoodDrop {
  id: number;
  itemKey: string;
}

interface FallingFood {
  id: number;
  x: number;
  y: number;
  waitY: number;
  t: number;
}

interface Sim {
  x: number;
  y: number;
  z: number;
  tz: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  pitch: number;
  tx: number;
  ty: number;
  air: boolean;
  jumping: boolean;
  nextJump: number;
  haze: string;
  cam: number;
  lastTrail: number;
  lastBubble: number;
  food: FallingFood | null;
  foods: FallingFood[];
  pointer: { x: number; y: number } | null;
}

const TRAIL_POOL = 22;
const BUBBLE_POOL = 10;
const DROP_POOL = 12;
const FISH_SCALE = 0.9;

/** Colours of the water depth layers for each background. */
const DEPTH: Record<
  string,
  { deep: string; far: string; sand: [string, string]; rays: number }
> = {
  lagoon: {
    deep: "#0b4f7a",
    far: "#2f86b4",
    sand: ["#e9cf93", "#d4b06a"],
    rays: 0.22,
  },
  coral_reef: {
    deep: "#0c3f78",
    far: "#2a79bf",
    sand: ["#f0d39c", "#d9b273"],
    rays: 0.2,
  },
  sunset_beach: {
    deep: "#123e6b",
    far: "#3a7fb0",
    sand: ["#f1c98d", "#d9a868"],
    rays: 0.18,
  },
  deep_sea: {
    deep: "#020b1c",
    far: "#0b2a52",
    sand: ["#1d2f4a", "#13223a"],
    rays: 0.06,
  },
  arctic: {
    deep: "#123f68",
    far: "#4f93c4",
    sand: ["#e2eef7", "#c4d7e6"],
    rays: 0.24,
  },
  ha_long_bay: {
    deep: "#0f4a52",
    far: "#3b8f94",
    sand: ["#d8c79a", "#b9a774"],
    rays: 0.18,
  },
  aurora: {
    deep: "#06203f",
    far: "#1b4d7c",
    sand: ["#2c4565", "#1e3350"],
    rays: 0.12,
  },
};

/** Where floor decorations stand: back row is further away, front row closer. */
const FLOOR_SLOTS = [
  { x: 14, row: "back" },
  { x: 62, row: "back" },
  { x: 86, row: "front" },
  { x: 36, row: "back" },
  { x: 24, row: "front" },
  { x: 52, row: "front" },
  { x: 88, row: "back" },
  { x: 72, row: "front" },
  { x: 6, row: "front" },
  { x: 50, row: "back" },
  { x: 38, row: "front" },
  { x: 96, row: "front" },
] as const;

const FLOOR_HEIGHT: Record<string, number> = {
  seagrass: 70,
  kelp: 230,
  red_coral: 92,
  anemone: 72,
  bubble_stone: 44,
  stone_arch: 104,
  giant_clam: 58,
  treasure_chest: 70,
  castle: 150,
  sunken_ship: 128,
  octopus: 82,
};
const BIG = new Set(["kelp", "castle", "sunken_ship", "stone_arch"]);

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

const FarRidge = memo(function FarRidge({ color }: { color: string }) {
  return (
    <svg
      viewBox="0 0 1600 300"
      preserveAspectRatio="none"
      className="absolute inset-x-[-8%] bottom-[6%] h-[46%] w-[116%]"
      aria-hidden
    >
      <path
        d="M0 300V190C80 150 140 170 210 120C260 86 300 110 360 140C430 175 470 120 540 92C600 70 640 110 700 150C770 196 820 160 880 120C940 82 990 70 1050 110C1110 150 1160 176 1230 140C1290 110 1340 96 1400 128C1460 160 1520 170 1600 140V300Z"
        fill={color}
        opacity=".55"
      />
      <path
        d="M0 300V230C120 200 200 236 320 214C420 196 470 230 590 220C700 210 760 180 880 200C1000 220 1080 236 1200 214C1320 192 1420 212 1600 200V300Z"
        fill={color}
        opacity=".75"
      />
    </svg>
  );
});

const Seabed = memo(function Seabed({ sand }: { sand: [string, string] }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 1600 160"
      preserveAspectRatio="none"
      className="absolute inset-x-[-6%] bottom-0 h-[22%] w-[112%]"
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}-sand`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sand[1]} />
          <stop offset=".35" stopColor={sand[0]} />
          <stop offset="1" stopColor={sand[1]} />
        </linearGradient>
        <pattern
          id={`${id}-ripples`}
          width="180"
          height="28"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M-20 18Q25 3 70 15T160 15T250 15"
            fill="none"
            stroke={sand[1]}
            strokeWidth="1.5"
            opacity=".24"
          />
          <path
            d="M-20 21Q25 6 70 18T160 18T250 18"
            fill="none"
            stroke="#fff7df"
            strokeWidth="1"
            opacity=".2"
          />
        </pattern>
        <clipPath id={`${id}-floor`}>
          <path d="M0 84C220 62 420 80 640 72C860 64 1060 86 1280 76C1420 70 1520 74 1600 70V160H0Z" />
        </clipPath>
      </defs>
      <path
        d="M0 60C200 30 380 50 560 40C760 28 940 56 1120 44C1300 32 1460 46 1600 36V160H0Z"
        fill={sand[1]}
        opacity=".7"
      />
      <path
        d="M0 84C220 62 420 80 640 72C860 64 1060 86 1280 76C1420 70 1520 74 1600 70V160H0Z"
        fill={`url(#${id}-sand)`}
      />
      <rect
        x="0"
        y="70"
        width="1600"
        height="90"
        fill={`url(#${id}-ripples)`}
        clipPath={`url(#${id}-floor)`}
      />
      <g stroke="#fff" strokeOpacity=".18" strokeWidth="2" fill="none">
        <path d="M80 112C160 104 240 112 320 106M520 120C620 112 700 122 800 114M980 108C1080 100 1160 110 1260 104M1340 130C1420 124 1500 130 1580 124" />
        <path d="M200 140C300 132 380 142 480 134M760 146C860 138 940 148 1040 140M1160 138C1260 130 1340 140 1440 132" />
      </g>
      <g fill="#000" fillOpacity=".12">
        <ellipse cx="240" cy="98" rx="10" ry="4" />
        <ellipse cx="910" cy="104" rx="14" ry="5" />
        <ellipse cx="1430" cy="96" rx="9" ry="3.5" />
      </g>
      <g fill="#fff" fillOpacity=".55">
        <path
          d="M700 100l3 6 6 1-5 4 2 6-6-3-6 3 2-6-5-4 6-1z"
          fill="#fb923c"
          fillOpacity=".8"
        />
        <ellipse cx="1120" cy="118" rx="6" ry="3" />
        <ellipse cx="420" cy="126" rx="5" ry="2.6" />
      </g>
    </svg>
  );
});

const Foreground = memo(function Foreground() {
  return (
    <>
      <svg
        viewBox="0 0 220 260"
        className="pond-fg pointer-events-none absolute -bottom-6 -left-10 h-[62%]"
        aria-hidden
      >
        <g fill="#062b3a" opacity=".85">
          <path
            className="dc-sway"
            d="M40 260C30 200 60 160 40 100C30 70 50 40 44 10C60 40 64 70 58 100C76 150 56 200 70 260Z"
          />
          <path
            className="dc-sway"
            style={{ animationDelay: "-1s" }}
            d="M80 260C76 210 100 180 90 130C84 100 98 80 96 50C110 84 112 110 106 140C118 180 100 220 110 260Z"
          />
          <path d="M0 260C10 220 50 210 90 220C130 230 160 240 180 260Z" />
        </g>
      </svg>
      <svg
        viewBox="0 0 260 160"
        className="pond-fg pointer-events-none absolute -bottom-4 -right-8 h-[34%]"
        aria-hidden
      >
        <path
          d="M20 160C10 120 40 80 90 70C140 60 200 80 230 120C246 140 250 150 252 160Z"
          fill="#05222f"
          opacity=".85"
        />
        <path
          d="M70 90C90 78 120 74 140 78"
          stroke="#fff"
          strokeOpacity=".08"
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    </>
  );
});

/** Drifting specks of marine snow, laid out once for the whole page (zero live CSS blur filters). */
const FLAKES = Array.from({ length: 16 }, (_, i) => ({
  left: (i * 41.3) % 100,
  top: 12 + ((i * 53.7) % 86),
  size: i % 4 === 0 ? 4 : 2 + (i % 3) * 0.6,
  duration: 11 + ((i * 7) % 10),
  delay: -((i * 3.1) % 20),
  soft: i % 4 === 0,
}));

const MarineSnow = memo(function MarineSnow() {
  const flakes = FLAKES;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="pond-snow absolute rounded-full bg-white"
          style={{
            left: `${f.left}%`,
            top: `${f.top}%`,
            width: f.size,
            height: f.size,
            opacity: f.soft ? 0.25 : 0.48,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
          }}
        />
      ))}
    </div>
  );
});

/** Light shafts as soft gradient bands. They sway with a transform only, so
 * the browser moves them on the graphics card instead of repainting. */
const GodRays = memo(function GodRays({ strength }: { strength: number }) {
  return (
    <div
      className="pond-rays-water pointer-events-none absolute inset-0"
      style={{ opacity: strength * 1.8 }}
      aria-hidden
    >
      {[
        [14, 6, 12],
        [33, 4, 7],
        [52, 7, 15],
        [70, 3.6, 8],
        [86, 5.4, 11],
      ].map(([x, w, spread], i) => (
        <span
          key={x}
          className="pond-ray absolute top-0 h-full"
          style={{
            left: `${x + spread * 0.15}%`,
            width: `${w + spread * 0.55}%`,
            animationDelay: `${-i * 1.7}s`,
          }}
        />
      ))}
    </div>
  );
});

/**
 * The pond with real depth: far ridges in haze, light shafts from the
 * surface, a sandy floor, decorations in two rows, companions, and a dolphin
 * that swims nearer and further, dashes swiftly to dropped food, and leaps.
 */
export const PondTank = memo(function PondTank({
  species,
  equipment,
  stage,
  weightGrams,
  mood,
  name,
  foods,
  celebrate,
  onEat,
  onInteract,
  children,
}: {
  species: string;
  equipment: PondEquipment;
  stage: PondStage;
  weightGrams: number;
  mood: PondMood;
  name: string;
  foods: readonly FoodDrop[];
  /** Changing this number makes the dolphin jump for joy. */
  celebrate: number;
  onEat: (id: number) => void;
  onInteract?: () => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ridgeLayer = useRef<HTMLDivElement>(null);
  const seabedLayer = useRef<HTMLDivElement>(null);
  const frontLayer = useRef<HTMLDivElement>(null);
  const fgLayer = useRef<HTMLDivElement>(null);
  const fish = useRef<HTMLButtonElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  const foodEls = useRef(new Map<number, HTMLDivElement>());
  const trail = useRef<HTMLDivElement>(null);
  const bubbles = useRef<HTMLDivElement>(null);
  const drops = useRef<HTMLDivElement>(null);
  const ripple = useRef<HTMLSpanElement>(null);
  const tempo = useRef(1);
  const steering = useRef(0);
  const size = useRef({ w: 900, h: 400 });
  const [boxSize, setBoxSize] = useState({ w: 900, h: 400 });
  const sim = useRef<Sim | null>(null);
  const layoutFish = useRef<() => void>(() => {});
  const live = useRef({
    weightGrams,
    stage,
    effect: equipment.effect,
    surface: SURFACE[equipment.background] ?? 0,
    onEat,
  });
  useEffect(() => {
    live.current = {
      weightGrams,
      stage,
      effect: equipment.effect,
      surface: SURFACE[equipment.background] ?? 0,
      onEat,
    };
  });

  const dims = useCallback(() => {
    const { w, h } = size.current;
    const dw =
      swimWidth(live.current.weightGrams) *
      FISH_SCALE *
      (1 + STAGE_ORDER.indexOf(live.current.stage) * 0.06) *
      clamp(w / 1100, 0.55, 1.15);
    return { w, h, dw, dh: dw * 0.6, surfaceY: live.current.surface * h };
  }, []);

  const bounds = useCallback(() => {
    const { w, h, dw, dh, surfaceY } = dims();
    return {
      left: dw * 0.5 + 8,
      right: w - dw * 0.5 - 8,
      top: Math.max(surfaceY + dh * 0.5 + 6, dh * 0.5 + 8),
      bottom: h * 0.84 - dh * 0.5,
    };
  }, [dims]);

  /**
   * The dolphin never turns in view. It swims out past a side of the pond,
   * turns around while hidden, and swims back in through the same side, so the
   * flat drawing is never seen edge-on.
   */
  const lane = useCallback(() => {
    const { w, dw } = dims();
    const margin = dw * 0.6;
    return { start: -margin, end: w + margin, length: w + margin * 2 };
  }, [dims]);

  /**
   * Distance to `x` measured forward. A target behind the dolphin counts as
   * the trip out to the side, around, and back.
   */
  const ahead = (s: Sim, x: number) => {
    const { start, end } = lane();
    const forward = (x - s.x) * s.face;
    if (forward >= 0) return forward;
    const edge = s.face === 1 ? end : start;
    return Math.abs(edge - s.x) + Math.abs(edge - x);
  };

  const wrap = (s: Sim) => {
    const { start, end } = lane();
    const out = s.face === 1 ? s.x > end : s.x < start;
    if (!out) return;
    s.x = s.face === 1 ? end : start;
    s.face = s.face === 1 ? -1 : 1;
    s.vx = s.face * Math.abs(s.vx);
    if (!s.food) pickTarget(s);
  };

  const pickTarget = (s: Sim) => {
    const b = bounds();
    const span = b.right - b.left;
    // Always somewhere ahead; past the edge is fine, the pond wraps around.
    s.tx = s.x + s.face * rand(span * 0.35, span * 0.95);
    s.ty = rand(b.top, b.bottom);
    s.tz = rand(0.35, 1);
  };

  const splash = (x: number, y: number, power: number) => {
    const pool = drops.current?.children;
    if (pool)
      for (let i = 0; i < pool.length; i++) {
        const el = pool[i] as HTMLElement;
        const dx = rand(-1, 1) * 46 * power;
        const up = rand(30, 70) * power;
        el.animate(
          [
            { transform: `translate(${x}px,${y}px) scale(.6)`, opacity: 1 },
            {
              transform: `translate(${x + dx * 0.6}px,${y - up}px) scale(1)`,
              opacity: 1,
              offset: 0.45,
            },
            {
              transform: `translate(${x + dx}px,${y + 8}px) scale(.5)`,
              opacity: 0,
            },
          ],
          {
            duration: 760 + Math.random() * 240,
            easing: "cubic-bezier(.2,.7,.4,1)",
          },
        );
      }
    ripple.current?.animate(
      [
        {
          transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(.2)`,
          opacity: 0.9,
        },
        {
          transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(1.6)`,
          opacity: 0,
        },
      ],
      { duration: 900, easing: "ease-out" },
    );
  };

  const jump = (s: Sim) => {
    const { surfaceY, w } = dims();
    if (s.air || s.food || surfaceY <= 0) return false;
    s.jumping = true;
    s.tz = 1;
    s.tx = s.x + s.face * w * 0.22;
    s.ty = surfaceY - 30;
    return true;
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => {
      size.current = { w: el.clientWidth, h: el.clientHeight };
      if (sim.current) {
        const b = bounds();
        const { start, end } = lane();
        sim.current.x = clamp(sim.current.x, start, end);
        sim.current.y = clamp(sim.current.y, b.top, b.bottom);
        layoutFish.current();
      }
      setBoxSize({ w: el.clientWidth, h: el.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [bounds, lane]);

  useEffect(() => {
    if (celebrate && sim.current) jump(sim.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrate]);

  useEffect(() => {
    if (!sim.current) return;
    const s = sim.current;
    const { w, h, dw, surfaceY } = dims();
    const b = bounds();
    const ids = new Set(foods.map((food) => food.id));
    s.foods = s.foods.filter((food) => ids.has(food.id));
    const padX = Math.max(44, dw * 0.35);
    for (const food of foods) {
      if (s.foods.some((drop) => drop.id === food.id)) continue;
      // Drop food right into visible water close ahead of the dolphin so it dashes immediately.
      const preferredX = s.x + s.face * (dw * 0.55 + 48 + (food.id % 4) * 20);
      const dropX = clamp(preferredX, padX, Math.max(padX, w - padX));
      const dropY = clamp(
        s.y - 54 - (food.id % 3) * 14,
        Math.max(surfaceY + 14, 18),
        Math.max(surfaceY + 24, h * 0.58),
      );
      s.foods.push({
        id: food.id,
        x: dropX,
        y: dropY,
        waitY: clamp(s.y, b.top, b.bottom),
        t: 0,
      });
    }
    s.food =
      s.foods.find((food) => food.id === s.food?.id) ?? s.foods[0] ?? null;
    if (s.food) {
      s.jumping = false;
      s.air = false;
      s.nextJump = performance.now() + 16000;
      s.tz = 1;
      if (Math.abs(s.food.x - s.x) > 12) {
        s.face = s.food.x >= s.x ? 1 : -1;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foods]);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const { w, h } = dims();
    const s: Sim = {
      x: w * 0.4,
      y: h * 0.58,
      z: 0.9,
      tz: 0.9,
      vx: 40,
      vy: 0,
      face: 1,
      pitch: 0,
      tx: w * 0.7,
      ty: h * 0.6,
      air: false,
      jumping: false,
      nextJump: performance.now() + rand(9000, 16000),
      haze: "",
      cam: 0,
      lastTrail: 0,
      lastBubble: 0,
      food: null,
      foods: [],
      pointer: null,
    };
    sim.current = s;

    const place = () => {
      const { dw, dh, h, w } = dims();
      const depth = waterDepth(s.z);
      const depthScale = depth.scale;
      // The colour filter only changes in a few steps, so the dolphin is not
      // re-filtered on every frame as it drifts nearer or further.
      const tint = waterDepth(Math.round(s.z * 5) / 5);
      const rot = s.pitch * s.face;
      // Near the sides the dolphin fades into murky water as it swims out,
      // and emerges from it on the other side.
      const inside = Math.min(s.x, w - s.x) + dw * 0.5;
      const emerge = clamp(inside / (dw * 0.9), 0, 1);
      if (fish.current) {
        fish.current.style.transform = `translate3d(${(s.x - dw / 2).toFixed(1)}px,${(s.y - dh / 2).toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) scale(${(s.face * depthScale).toFixed(4)},${depthScale.toFixed(4)})`;
        fish.current.style.opacity = String(
          (depth.opacity * (0.25 + 0.75 * emerge)).toFixed(3),
        );
        const haze = tint.filter;
        if (haze !== s.haze) {
          s.haze = haze;
          fish.current.style.filter = haze;
        }
      }
      if (shadow.current) {
        const floor = h * (0.9 - (1 - s.z) * 0.06);
        const lift = clamp((floor - s.y) / h, 0, 1);
        shadow.current.style.transform = `translate3d(${s.x.toFixed(1)}px,${floor.toFixed(1)}px,0) translate(-50%,-50%) scale(${((0.5 + 0.5 * s.z) * (1 - lift * 0.5)).toFixed(3)})`;
        shadow.current.style.opacity = s.air
          ? "0"
          : String((0.35 * (1 - lift) * s.z * emerge).toFixed(3));
        shadow.current.style.width = `${dw * 0.7}px`;
      }
      // Update parallax layers directly via GPU translate3d instead of mutating a root CSS variable at 60fps.
      if (ridgeLayer.current)
        ridgeLayer.current.style.transform = `translate3d(${(-s.cam * 10).toFixed(1)}px,0,0)`;
      if (seabedLayer.current)
        seabedLayer.current.style.transform = `translate3d(${(-s.cam * 24).toFixed(1)}px,0,0)`;
      if (frontLayer.current)
        frontLayer.current.style.transform = `translate3d(${(-s.cam * 40).toFixed(1)}px,0,0)`;
      if (fgLayer.current)
        fgLayer.current.style.transform = `translate3d(${(-s.cam * 70).toFixed(1)}px,0,0)`;
      for (const drop of s.foods) {
        const el = foodEls.current.get(drop.id);
        if (el) {
          el.style.opacity = "1";
          el.style.transform = `translate3d(${(drop.x - 18).toFixed(1)}px,${(drop.y - 18).toFixed(1)}px,0) rotate(${reduced ? 0 : (Math.sin(drop.t * 4) * 14).toFixed(1)}deg)`;
        }
      }
    };
    layoutFish.current = place;

    place();

    let last = performance.now();
    let frame = 0;
    let trailIndex = 0;
    let bubbleIndex = 0;

    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (dt <= 0 || (reduced && s.foods.length === 0)) return;
      const { w, dw, surfaceY } = dims();
      const b = bounds();
      const depthScale = waterDepth(s.z).scale;

      for (const drop of s.foods) {
        drop.t += dt;
        drop.y = Math.min(drop.y + 150 * dt, b.bottom);
        drop.x = clamp(drop.x + Math.sin(drop.t * 2.4) * 6 * dt, 24, w - 24);
      }
      if (s.food) {
        // Turn directly toward dropped food instead of wrapping around the edge of the tank.
        if (Math.abs(s.food.x - s.x) > dw * 0.14) {
          s.face = s.food.x >= s.x ? 1 : -1;
        }
        s.tx = s.food.x - s.face * dw * 0.36 * depthScale;
        s.ty = clamp(s.food.y, b.top, b.bottom);
        const mouthX = s.x + s.face * dw * 0.4 * depthScale;
        const eaten = s.foods.filter(
          (drop) =>
            Math.hypot(mouthX - drop.x, s.y - drop.y) < dw * 0.25 + 28 ||
            (reduced && drop.t > 0.12),
        );
        if (eaten.length) {
          const ids = new Set(eaten.map((drop) => drop.id));
          s.foods = s.foods.filter((drop) => !ids.has(drop.id));
          s.food = s.foods[0] ?? null;
          s.nextJump = now + rand(12000, 22000);
          for (const drop of eaten) {
            const el = foodEls.current.get(drop.id);
            if (el) el.style.opacity = "0";
            if (!reduced) splash(drop.x, drop.y, 0.45);
            live.current.onEat(drop.id);
          }
          if (!s.food) pickTarget(s);
        }
      }

      if (s.air) {
        s.vy += 620 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        wrap(s);
        if (s.vy > 0 && s.y > surfaceY + 6) {
          s.air = false;
          s.jumping = false;
          s.vy *= 0.45;
          splash(s.x, surfaceY, 1);
          s.nextJump = now + rand(16000, 32000);
          pickTarget(s);
          s.ty = rand((b.top + b.bottom) / 2, b.bottom);
        }
      } else {
        const followingPointer =
          !reduced && !s.food && !s.jumping && s.pointer !== null;
        if (
          !reduced &&
          !s.jumping &&
          !s.food &&
          !followingPointer &&
          now > s.nextJump &&
          surfaceY > 0
        )
          jump(s);
        let dx: number;
        let dy: number;
        let dist: number;
        if (s.food) {
          // Sprint directly at food with snappy acceleration so feeding finishes almost immediately (~0.35s).
          dx = s.tx - s.x;
          dy = s.ty - s.y;
          dist = Math.hypot(dx, dy) || 1;
        } else if (followingPointer && s.pointer) {
          const steered = resolvePointerSwimTarget({
            pointerX: s.pointer.x,
            pointerY: s.pointer.y,
            fishX: s.x,
            fishY: s.y,
            currentFace: s.face,
            bounds: b,
          });
          s.tx = steered.tx;
          s.ty = steered.ty;
          s.tz = steered.tz;
          if (steered.turned) {
            s.face = steered.nextFace;
            steering.current = s.face * 0.45;
          }
          dx = steered.dx;
          dy = steered.dy;
          dist = Math.max(steered.dist, 1);
        } else {
          // Targets during autonomous patrol stay ahead so edge wraps cleanly.
          dx = s.face * ahead(s, s.tx);
          dy = s.ty - s.y;
          dist = Math.hypot(dx, dy) || 1;
        }

        const cruise = s.food
          ? 560
          : s.jumping
            ? 260
            : followingPointer
              ? 125
              : 62;
        const ease = Math.min(1, dist / 90);
        const speed = s.food
          ? cruise
          : s.jumping
            ? cruise
            : followingPointer
              ? cruise * (dist < 24 ? 0 : ease)
              : cruise * Math.max(0.6, ease);
        const accel = s.food ? 14 : followingPointer ? 3.4 : 2.2;
        steering.current += (0 - steering.current) * Math.min(1, dt * 5);
        s.vx += ((dx / dist) * speed - s.vx) * Math.min(1, accel * dt);
        s.vy +=
          ((dy / dist) * speed - s.vy) * Math.min(1, accel * dt) +
          (s.food ? 0 : Math.sin(now / 900) * 6 * dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (!s.food && !followingPointer) {
          wrap(s);
        } else if (s.food) {
          s.x = clamp(s.x, b.left * 0.4, w - b.left * 0.4);
        } else {
          s.x = clamp(s.x, b.left, b.right);
        }
        if (s.jumping && s.y < surfaceY + 4 && s.vy < -60) {
          s.air = true;
          s.vy = Math.min(s.vy * 1.3, -300);
          s.vx = s.face * Math.max(Math.abs(s.vx), 90);
          splash(s.x, surfaceY, 0.8);
        } else {
          if (!s.jumping) s.y = clamp(s.y, b.top, b.bottom);
          if (!s.food && !s.jumping && !followingPointer && dist < 26)
            pickTarget(s);
        }
      }

      s.z += (s.tz - s.z) * Math.min(1, dt * 0.6);
      const camTarget = clamp((s.x - w / 2) / (w / 2), -1, 1);
      // Wrapping jumps the dolphin across the pond; let the camera follow slowly.
      s.cam += (camTarget - s.cam) * Math.min(1, dt * 1.5);

      // Feeding keeps the nose almost level, while free swimming can bank gently.
      const heading = (Math.atan2(s.vy, Math.abs(s.vx) + 24) * 180) / Math.PI;
      const pitchLimit = s.air ? 70 : s.food ? 10 : 22;
      const target = clamp(heading, -pitchLimit, pitchLimit);
      s.pitch += (target - s.pitch) * Math.min(1, dt * (s.air ? 10 : 4));

      const speedNow = Math.hypot(s.vx, s.vy);
      tempo.current = s.air
        ? 0.5
        : speedNow > 110
          ? 2.4
          : speedNow > 45
            ? 1.5
            : 0.9;

      const effect = live.current.effect;
      if (
        !reduced &&
        effect &&
        !s.air &&
        now - s.lastTrail >
          (effect === "bubble_trail" ? 90 : 150) * (pondPerf.lite ? 2 : 1) &&
        speedNow > 30
      ) {
        s.lastTrail = now;
        const el = trail.current?.children[trailIndex++ % TRAIL_POOL] as
          | HTMLElement
          | undefined;
        const px = s.x - s.face * dw * 0.46 * depthScale;
        const py = s.y + rand(-6, 6);
        el?.animate(
          [
            {
              transform: `translate(${px}px,${py}px) scale(.5) rotate(0deg)`,
              opacity: 0.95,
            },
            {
              transform: `translate(${px - s.face * rand(14, 34)}px,${py - rand(18, 44)}px) scale(${rand(0.9, 1.3)}) rotate(${rand(-40, 40)}deg)`,
              opacity: 0,
            },
          ],
          { duration: rand(1100, 1700), easing: "ease-out" },
        );
      }

      if (!reduced && !s.air && now - s.lastBubble > 1700) {
        s.lastBubble = now + rand(0, 1400);
        const el = bubbles.current?.children[bubbleIndex++ % BUBBLE_POOL] as
          | HTMLElement
          | undefined;
        const bx = s.x + s.face * dw * 0.12;
        const by = s.y - dw * 0.16;
        const top = Math.max(surfaceY, 0);
        el?.animate(
          [
            { transform: `translate(${bx}px,${by}px) scale(.5)`, opacity: 0.9 },
            {
              transform: `translate(${bx + rand(-10, 10)}px,${top + 4}px) scale(1)`,
              opacity: 0.2,
            },
          ],
          { duration: Math.max(600, (by - top) * 9), easing: "ease-in" },
        );
      }

      place();
    };

    const monitor = createFrameMonitor();
    const loop = (now: number) => {
      monitor.frame(Math.min((now - last) / 1000, 0.1));
      step(now);
      frame = requestAnimationFrame(loop);
    };
    // Nothing runs while the pond is scrolled away or the tab is hidden, so
    // coming back to it after a long time is as smooth as the first visit.
    let onScreen = true;
    let checked = 0;
    // Some embedded views pause animation frames and visibility updates. Keep
    // the pond moving there, and check by hand whether it is still in view.
    const watchdog = window.setInterval(() => {
      if (document.hidden) return;
      const now = performance.now();
      if ((!frame || now - last > 120) && now - checked > 400) {
        checked = now;
        const r = box.current?.getBoundingClientRect();
        const seen = !!r && r.bottom > 0 && r.top < window.innerHeight;
        if (seen !== onScreen) {
          onScreen = seen;
          sync();
        }
      }
      if (frame && now - last > 120) step(now);
    }, 60);

    const sync = () => {
      const running = onScreen && !document.hidden;
      box.current?.toggleAttribute("data-paused", !running);
      if (running && !frame) {
        last = performance.now();
        monitor.reset();
        frame = requestAnimationFrame(loop);
      } else if (!running && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    if (box.current) observer.observe(box.current);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      frame = 0;
      window.clearInterval(watchdog);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lite = useSyncExternalStore(
    pondPerf.subscribe,
    () => pondPerf.lite,
    () => false,
  );
  const surface = SURFACE[equipment.background] ?? 0;
  const theme = DEPTH[equipment.background] ?? DEPTH.lagoon;
  const dw =
    swimWidth(weightGrams) *
    FISH_SCALE *
    (1 + STAGE_ORDER.indexOf(stage) * 0.06) *
    clamp(boxSize.w / 1100, 0.55, 1.15);
  const unit = boxSize.h / 440;
  const floorItems = equipment.decor.filter((k) => !SWIMMERS.has(k));
  const ordered = [
    ...floorItems.filter((k) => BIG.has(k)),
    ...floorItems.filter((k) => !BIG.has(k)),
  ];
  const placed = ordered.map((key, i) => ({
    key,
    slot: FLOOR_SLOTS[i % FLOOR_SLOTS.length],
  }));
  const swimmers = equipment.decor.filter((k) => SWIMMERS.has(k));
  const floorPiece = (key: string, slot: (typeof FLOOR_SLOTS)[number]) => (
    <div
      key={key}
      className="absolute -translate-x-1/2"
      style={{ left: `${slot.x}%`, bottom: slot.row === "back" ? "13%" : "3%" }}
    >
      <DecorPiece
        itemKey={key}
        height={
          (FLOOR_HEIGHT[key] ?? 80) * unit * (slot.row === "back" ? 0.78 : 1)
        }
        style={
          slot.row === "back"
            ? { filter: "brightness(.85) saturate(.8)" }
            : undefined
        }
      />
    </div>
  );

  const updatePointerTarget = (clientX: number, clientY: number) => {
    const el = box.current;
    const s = sim.current;
    if (!el || !s) return;
    const rect = el.getBoundingClientRect();
    s.pointer = {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  return (
    <div
      ref={box}
      data-lite={lite || undefined}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") {
          updatePointerTarget(e.clientX, e.clientY);
        }
      }}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement | null)?.closest("[data-pond-dolphin]")) {
          updatePointerTarget(e.clientX, e.clientY);
          if (sim.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const rect = box.current?.getBoundingClientRect();
            if (rect) {
              const lx = e.clientX - rect.left;
              const ly = e.clientY - rect.top;
              const { surfaceY } = dims();
              if (ly > surfaceY) {
                splash(lx, ly, 0.28);
              }
            }
          }
        }
      }}
      onPointerLeave={() => {
        const s = sim.current;
        if (!s) return;
        s.pointer = null;
        if (!s.food && !s.jumping) {
          pickTarget(s);
        }
      }}
      className="pond-tank absolute inset-0 isolate overflow-hidden"
    >
      <PondScenery background={equipment.background} />
      <div
        ref={ridgeLayer}
        aria-hidden
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        <FarRidge color={theme.far} />
      </div>
      {swimmers.includes("manta_ray") && (
        <div
          aria-hidden
          className="pond-companion pond-cross-slow pointer-events-none absolute opacity-60"
          style={{
            top: `${surface * 100 + 14}%`,
          }}
        >
          <DecorPiece itemKey="manta_ray" height={70 * unit} />
        </div>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0"
        style={{
          top: `${surface * 100}%`,
          background: `linear-gradient(180deg,transparent 0%,${theme.deep}55 55%,${theme.deep}aa 100%)`,
        }}
      />
      <div
        aria-hidden
        className="pond-water-light pointer-events-none absolute inset-x-0 bottom-0"
        style={{ top: `${surface * 100}%` }}
      />
      <GodRays strength={theme.rays} />
      <div
        aria-hidden
        className="pond-caustics pointer-events-none absolute inset-x-0 bottom-0"
        style={{ top: `${surface * 100}%` }}
      />
      {surface > 0 && (
        <svg
          aria-hidden
          className="pond-wave pointer-events-none absolute left-0 h-4 w-[200%]"
          style={{ top: `calc(${surface * 100}% - 8px)` }}
          viewBox="0 0 400 16"
          preserveAspectRatio="none"
        >
          <path
            d="M0 8Q25 2 50 8T100 8T150 8T200 8T250 8T300 8T350 8T400 8"
            stroke="#fff"
            strokeOpacity=".7"
            strokeWidth="2"
            fill="none"
          />
        </svg>
      )}
      <MarineSnow />
      <div
        ref={seabedLayer}
        aria-hidden
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        <Seabed sand={theme.sand} />
        {placed
          .filter((p) => p.slot.row === "back")
          .map((p) => floorPiece(p.key, p.slot))}
      </div>
      <svg width="0" height="0" aria-hidden className="absolute">
        <defs>
          <linearGradient id="pond-rainbow" x1="0" x2="1">
            <stop offset="0" stopColor="#f87171" />
            <stop offset=".25" stopColor="#facc15" />
            <stop offset=".5" stopColor="#4ade80" />
            <stop offset=".75" stopColor="#38bdf8" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
      </svg>
      {swimmers.includes("sea_turtle") && (
        <div
          aria-hidden
          className="pond-companion pond-cross pointer-events-none absolute"
          style={{ top: "48%" }}
        >
          <DecorPiece itemKey="sea_turtle" height={66 * unit} />
        </div>
      )}
      {swimmers.includes("jellyfish") && (
        <div
          aria-hidden
          className="pond-companion pointer-events-none absolute"
          style={{ left: "72%", top: `${surface * 100 + 8}%` }}
        >
          <DecorPiece itemKey="jellyfish" height={96 * unit} />
        </div>
      )}
      {swimmers.includes("clownfish") && (
        <div
          aria-hidden
          className="pond-companion pond-school pointer-events-none absolute"
          style={{ top: "60%" }}
        >
          <DecorPiece itemKey="clownfish" height={44 * unit} />
        </div>
      )}
      {swimmers.includes("seahorse") && (
        <div
          aria-hidden
          className="pond-companion pointer-events-none absolute"
          style={{ left: "10%", top: "52%" }}
        >
          <DecorPiece itemKey="seahorse" height={64 * unit} />
        </div>
      )}
      <div
        ref={bubbles}
        aria-hidden
        className="pointer-events-none absolute inset-0"
      >
        {Array.from({ length: BUBBLE_POOL }, (_, i) => (
          <span
            key={i}
            className="absolute left-0 top-0 h-2.5 w-2.5 rounded-full border border-white/80 bg-white/20 opacity-0"
          />
        ))}
      </div>
      <div
        ref={trail}
        aria-hidden
        className="pointer-events-none absolute inset-0"
      >
        {Array.from({ length: TRAIL_POOL }, (_, i) => (
          <svg
            key={i}
            viewBox="-10 -10 20 20"
            width="20"
            height="20"
            className="absolute -left-2.5 -top-2.5 opacity-0"
          >
            <EffectParticle effect={equipment.effect ?? "bubble_trail"} />
          </svg>
        ))}
      </div>
      <span
        ref={shadow}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 h-6 rounded-[50%] opacity-0 will-change-transform"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(2,12,28,0.55) 0%, rgba(2,12,28,0.18) 55%, transparent 75%)",
        }}
      />
      {foods.map((food) => (
        <div
          key={food.id}
          ref={(el) => {
            if (el) foodEls.current.set(food.id, el);
            else foodEls.current.delete(food.id);
          }}
          data-pond-food={food.id}
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 opacity-0"
        >
          <FoodIcon itemKey={food.itemKey} size={36} />
        </div>
      ))}
      <button
        type="button"
        ref={fish}
        data-pond-dolphin
        aria-label={name}
        className="absolute left-0 top-0 origin-center border-0 bg-transparent p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/80 will-change-transform"
        style={{ width: dw, height: dw * 0.6 }}
        onClick={() => {
          onInteract?.();
          if (sim.current) jump(sim.current);
        }}
      >
        {(stage === "legend" || stage === "ancient") && (
          <span
            aria-hidden
            className="pond-legend-halo absolute inset-[-18%] rounded-full"
          />
        )}
        <PondDolphin
          species={species}
          equipment={equipment}
          stage={stage}
          width={dw}
          swim
          tempo={tempo}
          steering={steering}
          mood={mood}
          title={name}
          className="relative cursor-pointer"
        />
      </button>
      <div
        ref={frontLayer}
        aria-hidden
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        {placed
          .filter((p) => p.slot.row === "front")
          .map((p) => floorPiece(p.key, p.slot))}
        {swimmers.includes("crab") && (
          <div className="pond-crab absolute bottom-[4%]">
            <DecorPiece itemKey="crab" height={38 * unit} />
          </div>
        )}
      </div>
      <div
        ref={fgLayer}
        aria-hidden
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        <Foreground />
      </div>
      <div
        ref={drops}
        aria-hidden
        className="pointer-events-none absolute inset-0"
      >
        {Array.from({ length: DROP_POOL }, (_, i) => (
          <span
            key={i}
            className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-white/90 opacity-0"
          />
        ))}
      </div>
      <span
        ref={ripple}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 h-6 w-24 rounded-[50%] border-2 border-white/80 opacity-0"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 shadow-[inset_0_0_120px_rgba(2,12,28,.55)]"
      />
      {children}
    </div>
  );
});

/** Motion for the pond, its decorations and companions; the page injects it once. */
export const POND_TANK_CSS = `
.pond-water-light{background:radial-gradient(ellipse at 32% 0%,rgba(167,243,250,.21),transparent 58%),linear-gradient(180deg,transparent 40%,rgba(3,32,54,.14));mix-blend-mode:screen}
.pond-tank{container-type:size;contain:layout paint style}
.pond-rays-water{mix-blend-mode:soft-light}
.pond-ray{transform-origin:50% 0;transform:skewX(14deg);background:linear-gradient(180deg,rgba(224,252,255,.8),rgba(212,249,255,.24) 55%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 35%,#000 65%,transparent);mask-image:linear-gradient(90deg,transparent,#000 35%,#000 65%,transparent);will-change:transform}
.pond-caustics{overflow:hidden;mix-blend-mode:soft-light}
.pond-caustics::before,.pond-caustics::after{content:"";position:absolute;background-size:520px 260px;will-change:transform}
.pond-caustics::before{inset:0 -520px -260px 0;background-image:radial-gradient(ellipse 120px 40px at 20% 30%,rgba(255,255,255,.16),transparent 70%),radial-gradient(ellipse 100px 34px at 45% 85%,rgba(255,255,255,.1),transparent 70%)}
.pond-caustics::after{inset:0 0 0 -520px;background-image:radial-gradient(ellipse 160px 50px at 70% 60%,rgba(255,255,255,.12),transparent 70%)}
.pond-tank[data-paused],.pond-tank[data-paused] *,.pond-tank[data-paused] *::before,.pond-tank[data-paused] *::after{animation-play-state:paused!important}
.pond-tank[data-lite] .pond-caustics,.pond-tank[data-lite] .pond-snow{display:none}
.pond-tank[data-lite] .pond-ray,.pond-tank[data-lite] .pond-decor .dc-color{animation:none!important}
.pond-legend-halo{background:radial-gradient(circle,rgba(253,224,71,.45) 0%,rgba(253,224,71,.12) 45%,transparent 70%)}
.pond-decor .dc-sway,.pond-fg .dc-sway{transform-box:fill-box;transform-origin:50% 100%}
.pond-decor .dc-tent,.pond-decor .dc-breathe,.pond-decor .dc-bell,.pond-decor .dc-fin,.pond-decor .dc-pinch{transform-box:fill-box;transform-origin:50% 100%}
.pond-decor .dc-bell{transform-origin:50% 0}
.pond-decor .dc-lid{transform-box:fill-box;transform-origin:0 100%}
.pond-decor .dc-flap{transform-box:fill-box;transform-origin:100% 100%}
.pond-decor .dc-flap-back{transform-box:fill-box;transform-origin:100% 0}
.pond-decor .dc-wing{transform-box:fill-box;transform-origin:100% 20%}
.pond-decor .dc-wing-r{transform-box:fill-box;transform-origin:0 20%}
.pond-decor .dc-flag{transform-box:fill-box;transform-origin:0 50%}
.pond-crab,.pond-cross,.pond-cross-slow,.pond-school{left:0;will-change:transform}
.pond-crab{transform:translateX(20cqw)}
.pond-cross{transform:translateX(-20cqw)}
.pond-cross-slow{transform:translateX(-25cqw)}
.pond-school{transform:translateX(30cqw)}
@media (prefers-reduced-motion:no-preference){
  .pond-caustics::before{animation:pond-caustics-a 14s linear infinite}
  .pond-caustics::after{animation:pond-caustics-b 14s linear infinite}
  .pond-wave{animation:pond-wave 6s linear infinite}
  .pond-legend-halo{animation:pond-halo 2.6s ease-in-out infinite}
  .pond-ray{animation:pond-ray 7s ease-in-out infinite alternate}
  .pond-snow{animation:pond-snow linear infinite}
  .pond-decor .dc-sway,.pond-fg .dc-sway{animation:dc-sway 4.5s ease-in-out infinite alternate}
  .pond-decor .dc-tent{animation:dc-tent 2.6s ease-in-out infinite alternate}
  .pond-decor .dc-breathe{animation:dc-breathe 5s ease-in-out infinite alternate}
  .pond-decor .dc-rise{animation:dc-rise 2.4s ease-in infinite}
  .pond-decor .dc-lid{animation:dc-lid 7s ease-in-out infinite}
  .pond-decor .dc-sparkle{animation:dc-sparkle 7s ease-in-out infinite}
  .pond-decor .dc-glow{animation:dc-glow 2.4s ease-in-out infinite}
  .pond-decor .dc-flag{animation:dc-flag 1.2s ease-in-out infinite alternate}
  .pond-decor .dc-walk{animation:dc-walk .5s steps(2) infinite}
  .pond-decor .dc-pinch{animation:dc-pinch 1.6s ease-in-out infinite}
  .pond-decor .dc-swim-fish{animation:dc-wiggle .6s ease-in-out infinite alternate}
  .pond-decor .dc-bob{animation:dc-bob 3s ease-in-out infinite}
  .pond-decor .dc-fin{animation:dc-fin .4s ease-in-out infinite alternate}
  .pond-decor .dc-flap{animation:dc-flap 2.2s ease-in-out infinite}
  .pond-decor .dc-flap-back{animation:dc-flap 2.2s ease-in-out -1.1s infinite}
  .pond-decor .dc-drift{animation:dc-drift 9s ease-in-out infinite}
  .pond-decor .dc-bell{animation:dc-bell 1.6s ease-in-out infinite}
  .pond-decor .dc-color{animation:dc-color 12s linear infinite}
  .pond-decor .dc-wing{animation:dc-wing 3s ease-in-out infinite}
  .pond-decor .dc-wing-r{animation:dc-wing 3s ease-in-out infinite}
  .pond-crab{animation:pond-crab 26s ease-in-out infinite alternate}
  .pond-cross{animation:pond-cross 46s linear infinite}
  .pond-cross-slow{animation:pond-cross 70s linear -20s infinite}
  .pond-school{animation:pond-school 22s ease-in-out infinite}
}
@keyframes pond-caustics-a{from{transform:translate(0,0)}to{transform:translate(-520px,-260px)}}
@keyframes pond-caustics-b{from{transform:translateX(0)}to{transform:translateX(520px)}}
@keyframes pond-wave{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes pond-halo{0%,100%{opacity:.6;transform:scale(.95)}50%{opacity:1;transform:scale(1.05)}}
@keyframes pond-ray{from{transform:skewX(8deg);opacity:.6}to{transform:skewX(20deg);opacity:1}}
@keyframes pond-snow{from{transform:translate(0,0)}to{transform:translate(30px,-120px)}}
@keyframes dc-sway{from{transform:rotate(-5deg)}to{transform:rotate(5deg)}}
@keyframes dc-tent{from{transform:rotate(-9deg)}to{transform:rotate(9deg)}}
@keyframes dc-breathe{from{transform:scale(.98)}to{transform:scale(1.02)}}
@keyframes dc-rise{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(-60px);opacity:0}}
@keyframes dc-lid{0%,55%,100%{transform:rotate(0)}65%,85%{transform:rotate(-28deg)}}
@keyframes dc-sparkle{0%,58%,100%{opacity:0}66%,84%{opacity:1}}
@keyframes dc-glow{0%,100%{opacity:.6}50%{opacity:1}}
@keyframes dc-flag{from{transform:scaleX(.8)}to{transform:scaleX(1.1)}}
@keyframes dc-walk{from{transform:translateX(-1px)}to{transform:translateX(1px)}}
@keyframes dc-pinch{0%,80%,100%{transform:rotate(0)}90%{transform:rotate(-12deg)}}
@keyframes dc-wiggle{from{transform:translateY(-1px)}to{transform:translateY(1.5px)}}
@keyframes dc-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
@keyframes dc-fin{from{transform:scaleX(.7)}to{transform:scaleX(1.1)}}
@keyframes dc-flap{0%,100%{transform:rotate(-10deg)}50%{transform:rotate(18deg)}}
@keyframes dc-drift{0%,100%{transform:translate(0,0)}50%{transform:translate(-24px,26px)}}
@keyframes dc-bell{0%,100%{transform:scaleY(1) scaleX(1)}50%{transform:scaleY(.86) scaleX(1.08)}}
@keyframes dc-color{from{filter:hue-rotate(0)}to{filter:hue-rotate(360deg)}}
@keyframes dc-wing{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(8deg)}}
@keyframes pond-crab{from{transform:translateX(12cqw)}to{transform:translateX(78cqw)}}
@keyframes pond-cross{from{transform:translateX(-20cqw)}to{transform:translateX(115cqw)}}
@keyframes pond-school{0%{transform:translate(18cqw,0) scaleX(1)}45%{transform:translate(68cqw,-30px) scaleX(1)}50%{transform:translate(68cqw,-30px) scaleX(-1)}95%{transform:translate(18cqw,0) scaleX(-1)}100%{transform:translate(18cqw,0) scaleX(1)}}
`;
