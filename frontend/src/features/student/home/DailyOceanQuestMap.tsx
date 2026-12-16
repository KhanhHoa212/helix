import { Fragment, memo, useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Fish,
  Gamepad2,
  GraduationCap,
  Headphones,
  Mic,
  Star,
  Target,
  Trophy,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PondDolphin } from "@/features/student/pond/PondArt";
import { DECOR_ART } from "@/features/student/pond/pondDecor";
import { DEFAULT_EQUIPMENT } from "@/features/student/pond/pondCatalog";
import type { PondDolphin as DolphinData } from "@/features/student/pond/pondTypes";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

export type DailyQuestIcon =
  | "vocab"
  | "skill"
  | "speaking"
  | "listening"
  | "games"
  | "pond";

export interface DailyQuestStop {
  id: string;
  icon: DailyQuestIcon;
  title: string;
  hint: string;
  done: boolean;
  to: string;
  /** Optional direct action (e.g. 1-tap self-study start straight from the map). */
  onActivate?: () => void;
  zone: "warmup" | "practice" | "reward";
  /** An extra after today's route: shown and ticked like the others, but not counted in the progress and never the next stop. */
  bonus?: boolean;
}

export interface QuestPlacementBanner {
  title: string;
  body: string;
  cta: string;
  onClick: () => void;
}

const ICONS: Record<DailyQuestIcon, LucideIcon> = {
  vocab: BookOpen,
  skill: Target,
  speaking: Mic,
  listening: Headphones,
  games: Gamepad2,
  pond: Fish,
};

// Balanced vertical S-curve offsets tuned for both desktop and 375px mobile
const CURVE_OFFSETS = [-48, 52, -56, 54, -44, 16];
const ROW_H = 112;
const ACTIVE_EXTRA_TOP = 26;
/** The gap that holds the "Practise more" label between today's route and the extras. */
const EXTRAS_GAP = 44;

const BUBBLES = [
  { left: "10%", size: 8, dur: 9.2, delay: -1.4 },
  { left: "24%", size: 5, dur: 11.4, delay: -5.1 },
  { left: "74%", size: 7, dur: 10.1, delay: -3.2 },
  { left: "88%", size: 9, dur: 12.2, delay: -7.5 },
  { left: "16%", size: 6, dur: 8.6, delay: -6.0 },
  { left: "83%", size: 5, dur: 9.8, delay: -2.1 },
];

function DecorSprite({
  id,
  width,
  className,
}: {
  id: keyof typeof DECOR_ART;
  width: number;
  className?: string;
}) {
  const item = DECOR_ART[id];
  if (!item) return null;
  const height = Math.round((width * item.h) / item.w);
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={height}
      viewBox={`0 0 ${item.w} ${item.h}`}
      className={cn("overflow-visible", className)}
    >
      {item.art}
    </svg>
  );
}

/** Airy theme-blended shallow-lagoon canvas + smooth GPU sea life + Duolingo/Coursera locked progression. */
export const DAILY_QUEST_CSS = `
.quest-lagoon-stage {
  background: linear-gradient(
    180deg,
    #f6fbff 0%,
    #eaf6fe 36%,
    #dff2fc 72%,
    #d4edf9 100%
  );
  border-color: var(--blue-100);
}
[data-theme="paper"] .quest-lagoon-stage {
  background: linear-gradient(
    180deg,
    #f8fbfa 0%,
    #edf7f4 40%,
    #e2f2ee 76%,
    #d8ece6 100%
  );
  border-color: rgba(15, 118, 110, 0.18);
}
[data-theme="dusk"] .quest-lagoon-stage {
  background: linear-gradient(
    180deg,
    #10233a 0%,
    #0e2036 48%,
    #0b1a2d 100%
  );
  border-color: rgba(56, 189, 248, 0.18);
}
[data-theme="lagoon"] .quest-lagoon-stage {
  background: linear-gradient(
    180deg,
    #0c2c30 0%,
    #0a2529 50%,
    #081e21 100%
  );
  border-color: rgba(45, 212, 191, 0.2);
}

.quest-stage-head {
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 64%, transparent);
}
.quest-seabed-back {
  fill: rgba(14, 116, 144, 0.08);
}
.quest-seabed-front {
  fill: rgba(14, 116, 144, 0.13);
}
.quest-ray-layer {
  opacity: 1;
}
[data-theme="dusk"] .quest-ray-layer,
[data-theme="lagoon"] .quest-ray-layer {
  opacity: 0.16;
}
[data-theme="dusk"] .quest-seabed-back,
[data-theme="lagoon"] .quest-seabed-back {
  fill: rgba(56, 189, 248, 0.06);
}
[data-theme="dusk"] .quest-seabed-front,
[data-theme="lagoon"] .quest-seabed-front {
  fill: rgba(56, 189, 248, 0.11);
}

.quest-node-done {
  background: linear-gradient(180deg, #34d399 0%, #10b981 100%);
  color: #ffffff;
  box-shadow: 0 6px 0 #047857, 0 10px 20px rgba(4, 120, 87, 0.24);
}
.quest-node-done:active {
  transform: translateY(3px);
  box-shadow: 0 3px 0 #047857;
}
.quest-node-current {
  background: linear-gradient(180deg, #fbbf24 0%, #f59e0b 100%);
  color: #ffffff;
  box-shadow: 0 7px 0 #b45309, 0 0 0 6px rgba(245, 158, 11, 0.2), 0 12px 24px rgba(180, 83, 9, 0.25);
}
.quest-node-current:active {
  transform: translateY(3px);
  box-shadow: 0 3px 0 #b45309, 0 0 0 5px rgba(245, 158, 11, 0.2);
}
.quest-node-open {
  background: var(--surface);
  border: 2px solid color-mix(in srgb, var(--blue-500) 42%, var(--line));
  color: var(--blue-700);
  box-shadow: 0 5px 0 color-mix(in srgb, var(--blue-600) 24%, var(--line-dark));
}
.quest-node-open:hover {
  border-color: var(--blue-500);
  color: var(--blue-600);
}
.quest-node-open:active {
  transform: translateY(3px);
  box-shadow: 0 2px 0 color-mix(in srgb, var(--blue-600) 24%, var(--line-dark));
}
[data-theme="dusk"] .quest-node-open,
[data-theme="lagoon"] .quest-node-open {
  background: rgba(17, 38, 64, 0.92);
  border-color: rgba(56, 189, 248, 0.36);
  color: #7dd3fc;
  box-shadow: 0 5px 0 rgba(4, 12, 24, 0.72);
}
.quest-pointer-pill {
  background: #f59e0b;
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(180, 83, 9, 0.28);
}
.quest-bubble {
  border: 1.5px solid rgba(14, 165, 233, 0.34);
  background: rgba(255, 255, 255, 0.55);
}
[data-theme="dusk"] .quest-bubble,
[data-theme="lagoon"] .quest-bubble {
  border: 1px solid rgba(125, 211, 252, 0.32);
  background: rgba(125, 211, 252, 0.14);
}
.quest-swim-lane {
  container-type: inline-size;
}

@media (prefers-reduced-motion: no-preference) {
  .quest-dolphin-float {
    animation: quest-float 2.8s ease-in-out infinite;
    will-change: transform;
  }
  .quest-dolphin-jump {
    animation: quest-jump 0.65s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .quest-pill-bob {
    animation: quest-bob 2s ease-in-out infinite;
    will-change: transform;
  }
  .quest-ring-pulse {
    animation: quest-ripple 2.4s ease-out infinite;
    will-change: transform, opacity;
  }
  .quest-bubble {
    animation: quest-bubble-rise linear infinite;
    will-change: transform, opacity;
  }
  .quest-fish-cruise {
    animation: quest-fish-swim 18s ease-in-out infinite;
    will-change: transform;
  }
  .quest-turtle-glide {
    animation: quest-turtle-drift 15s ease-in-out infinite;
    will-change: transform;
  }
  .quest-jelly-drift {
    animation: quest-jelly-bob 5.5s ease-in-out infinite;
    will-change: transform;
  }
  .quest-seahorse-bob {
    animation: quest-seahorse-float 4.2s ease-in-out infinite;
    will-change: transform;
  }
  .quest-crab-walk {
    animation: quest-crab-scuttle 8s ease-in-out infinite;
    will-change: transform;
  }
}
@keyframes quest-float {
  0%, 100% { transform: translate3d(0, 0, 0) rotate(-2deg); }
  50% { transform: translate3d(0, -8px, 0) rotate(2.5deg); }
}
@keyframes quest-jump {
  0% { transform: translate3d(0, 0, 0) scale(1); }
  38% { transform: translate3d(0, -24px, 0) rotate(-12deg) scale(1.08); }
  72% { transform: translate3d(0, -6px, 0) rotate(5deg) scale(1.02); }
  100% { transform: translate3d(0, 0, 0) scale(1); }
}
@keyframes quest-shake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  20% { transform: translate3d(-6px, 0, 0) rotate(-4deg); }
  45% { transform: translate3d(6px, 0, 0) rotate(4deg); }
  70% { transform: translate3d(-4px, 0, 0) rotate(-2deg); }
  88% { transform: translate3d(3px, 0, 0); }
}
@keyframes quest-bob {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(0, -4px, 0); }
}
@keyframes quest-ripple {
  0% { transform: scale(0.92); opacity: 0.7; }
  100% { transform: scale(1.58); opacity: 0; }
}
@keyframes quest-bubble-rise {
  0% { transform: translate3d(0, 24px, 0) scale(0.7); opacity: 0; }
  18% { opacity: 0.72; }
  100% { transform: translate3d(12px, -680px, 0) scale(1.15); opacity: 0; }
}
@keyframes quest-fish-swim {
  0%   { transform: translate3d(4cqw, 0px, 0) scaleX(1); }
  24%  { transform: translate3d(42cqw, -10px, 0) scaleX(1); }
  46%  { transform: translate3d(calc(92cqw - 100%), 4px, 0) scaleX(1); }
  50%  { transform: translate3d(calc(92cqw - 100%), 0px, 0) scaleX(-1); }
  74%  { transform: translate3d(44cqw, -12px, 0) scaleX(-1); }
  96%  { transform: translate3d(4cqw, 2px, 0) scaleX(-1); }
  100% { transform: translate3d(4cqw, 0px, 0) scaleX(1); }
}
@keyframes quest-turtle-drift {
  0%, 100% { transform: translate3d(0, 0, 0) rotate(-3deg); }
  35% { transform: translate3d(26px, -16px, 0) rotate(2deg); }
  70% { transform: translate3d(10px, 12px, 0) rotate(-4deg); }
}
@keyframes quest-jelly-bob {
  0%, 100% { transform: translate3d(0, 0, 0) rotate(-3deg); }
  50% { transform: translate3d(-8px, -18px, 0) rotate(3deg); }
}
@keyframes quest-seahorse-float {
  0%, 100% { transform: translate3d(0, 0, 0) rotate(2deg); }
  50% { transform: translate3d(5px, -12px, 0) rotate(-3deg); }
}
@keyframes quest-crab-scuttle {
  0%, 100% { transform: translate3d(0, 0, 0); }
  30% { transform: translate3d(28px, -2px, 0); }
  50% { transform: translate3d(28px, 0, 0); }
  80% { transform: translate3d(-12px, -2px, 0); }
}
`;

export const DailyOceanQuestMap = memo(function DailyOceanQuestMap({
  stops,
  cefrLevel,
  dolphin,
  placementBanner,
  onNavigate,
}: {
  stops: DailyQuestStop[];
  cefrLevel: string | null;
  dolphin: DolphinData | null;
  placementBanner?: QuestPlacementBanner | null;
  onNavigate: (to: string) => void;
}) {
  const { t } = useTranslation(["studentHome", "selfStudy"]);
  const [jumpTick, setJumpTick] = useState(0);
  const [cheerIdx, setCheerIdx] = useState<number | null>(null);

  useEffect(() => {
    if (cheerIdx === null) return;
    const timer = window.setTimeout(() => setCheerIdx(null), 3200);
    return () => window.clearTimeout(timer);
  }, [cheerIdx, jumpTick]);

  // Today's route is what the progress counts; the extras never become the next stop. The stops come as walked: the ones done
  // today first (an extra done today among them), then the open route, then the open extras under "Practise more".
  const routeStops = stops.filter((s) => !s.bonus);
  const doneCount = routeStops.filter((s) => s.done).length;
  const totalCount = routeStops.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
  const nextIndex = stops.findIndex((s) => !s.bonus && !s.done);
  const activeStop = nextIndex >= 0 ? stops[nextIndex] : null;
  const allDone = nextIndex === -1 && totalCount > 0;
  let lastRouteIndex = -1;
  stops.forEach((s, i) => {
    if (!s.bonus) lastRouteIndex = i;
  });
  // "Practise more" opens before the first extra after the route; an extra done today and drawn above the route has no label.
  const firstExtra = stops.findIndex((s, i) => s.bonus && i > lastRouteIndex);

  const dolphinSpecies = dolphin?.species ?? "bottlenose";
  const dolphinEquip = dolphin?.equipment ?? DEFAULT_EQUIPMENT;
  const dolphinStage = dolphin?.stage ?? "baby";

  const cheers = [
    t("dailyQuest.cheers.c1"),
    t("dailyQuest.cheers.c2"),
    t("dailyQuest.cheers.c3"),
    t("dailyQuest.cheers.c4"),
  ];

  // Pure functional coordinate computation so the curved ocean trail passes dead-center through every stone
  const svgHalfW = 150;
  const points = stops.map((stop, idx) => {
    const isCurrent = idx === nextIndex;
    const extraBefore =
      (nextIndex >= 0 && idx >= nextIndex ? ACTIVE_EXTRA_TOP : 0) +
      (firstExtra >= 0 && idx >= firstExtra ? EXTRAS_GAP : 0);
    const cy = idx * ROW_H + extraBefore + ROW_H / 2;
    const offset = CURVE_OFFSETS[idx % CURVE_OFFSETS.length];
    return {
      stop,
      idx,
      // The stop's number on today's route, counting route stops only.
      routeNumber: stops.slice(0, idx + 1).filter((s) => !s.bonus).length,
      isCurrent,
      isLast: idx === lastRouteIndex,
      offset,
      cx: svgHalfW + offset,
      cy,
    };
  });
  const totalTrailH =
    stops.length * ROW_H +
    (nextIndex >= 0 ? ACTIVE_EXTRA_TOP : 0) +
    (firstExtra >= 0 ? EXTRAS_GAP : 0);

  // Anchor the student's real dolphin cleanly beside the active mission (24px clear gap on the opposite side of the label — ZERO flicker & ZERO overlap!)
  const dolphinAnchorIdx =
    nextIndex >= 0 ? nextIndex : Math.max(0, lastRouteIndex);
  const dolphinAnchor = points[dolphinAnchorIdx] ?? points[0];
  const dolphinOnRight = dolphinAnchor ? dolphinAnchor.offset > 0 : false;
  const dolphinLeftPx = dolphinAnchor
    ? dolphinOnRight
      ? dolphinAnchor.offset + 62
      : dolphinAnchor.offset - 198
    : -198;
  const dolphinTopPx = dolphinAnchor ? dolphinAnchor.cy - 44 : 40;

  const triggerDolphinCheer = () => {
    setJumpTick((n) => n + 1);
    setCheerIdx((prev) => (prev === null ? 0 : (prev + 1) % cheers.length));
  };

  const activateStop = (stop: DailyQuestStop) => {
    if (stop.onActivate) stop.onActivate();
    else onNavigate(stop.to);
  };

  return (
    <section
      data-daily-quest-map
      aria-labelledby="daily-quest-title"
      className="quest-lagoon-stage relative flex h-full flex-col overflow-hidden rounded-[22px] border shadow-[var(--shadow-card)]"
    >
      {/* Delicate sunlit water rays & soft sandy seabed (airy, cohesive with page theme) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 840"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="airy-ray" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="quest-ray-layer">
          <polygon points="90,0 240,0 110,480 -30,480" fill="url(#airy-ray)" />
          <polygon points="410,0 560,0 430,520 280,520" fill="url(#airy-ray)" />
        </g>
        <path
          d="M0 778 Q 210 746 420 776 T 800 768 L 800 840 L 0 840 Z"
          className="quest-seabed-back"
        />
        <path
          d="M0 804 Q 260 784 520 808 T 800 796 L 800 840 L 0 840 Z"
          className="quest-seabed-front"
        />
      </svg>

      {/* Ambient gently rising bubbles */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {BUBBLES.map((b, i) => (
          <span
            key={i}
            className="quest-bubble absolute bottom-0 rounded-full"
            style={{
              left: b.left,
              width: b.size,
              height: b.size,
              animationDuration: `${b.dur}s`,
              animationDelay: `${b.delay}s`,
            }}
          />
        ))}
      </div>

      {/* Header: Clean, crisp, zero clutter */}
      <header className="quest-stage-head relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            id="daily-quest-title"
            className="m-0 text-base font-extrabold tracking-tight text-ink sm:text-lg"
          >
            {t("dailyQuest.title")}
          </h2>

          <button
            type="button"
            onClick={() => onNavigate("/student/proficiency")}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-xs font-bold text-brand-700 transition-colors hover:border-brand-300 hover:bg-surface-hover"
          >
            <GraduationCap size={13} aria-hidden="true" />
            {cefrLevel
              ? t("dailyQuest.levelTrack", { level: cefrLevel })
              : t("dailyQuest.starterTrack")}
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tabular-nums text-ink-muted">
              {t("dailyQuest.progressCount", {
                done: doneCount,
                total: totalCount,
              })}
            </span>
            <div
              className="hidden h-2 w-24 overflow-hidden rounded-full bg-surface-muted sm:block"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={totalCount}
              aria-valuenow={doneCount}
            >
              <div
                className="h-full rounded-full bg-brand-600 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("/student/learning")}
            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-brand-700 transition-colors hover:border-brand-300 hover:bg-surface-hover"
          >
            <span>{t("dailyQuest.openHubDeep")}</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
          {activeStop ? (
            <button
              type="button"
              onClick={() => activateStop(activeStop)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-[13px] font-bold text-white shadow-[0_3px_0_var(--blue-800)] transition-transform hover:bg-brand-700 active:translate-y-px"
            >
              {t("dailyQuest.startNext", { step: activeStop.title })}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3.5 text-xs font-extrabold text-emerald-700">
              <Check size={15} strokeWidth={3} aria-hidden="true" />
              {t("dailyQuest.allDone")}
            </span>
          )}
        </div>
      </header>

      {/* Synced Placement Check Banner (only when unplaced or resuming an open placement test) */}
      {placementBanner && (
        <div className="relative z-20 mx-4 mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-300/70 bg-surface/95 px-4 py-3 shadow-xs sm:mx-6">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Compass size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="m-0 text-xs font-extrabold text-ink sm:text-[13px]">
                {placementBanner.title}
              </p>
              <p className="m-0 mt-0.5 text-[11px] leading-snug text-ink-muted sm:text-xs">
                {placementBanner.body}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={placementBanner.onClick}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-xs font-bold text-white shadow-[0_2px_0_var(--blue-800)] transition-transform hover:bg-brand-700 active:translate-y-px"
          >
            <span>{placementBanner.cta}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* LIVING OCEAN JOURNEY STAGE */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center overflow-x-clip px-4 py-6 sm:px-6 sm:py-7">
        {/* LIVING SEA CREATURES LAYER — Helix's own hand-crafted PondArt friends swimming smoothly */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden overflow-hidden sm:block"
        >
          {/* Upper water lane: School of playful clownfish cruising end-to-end */}
          <div className="quest-swim-lane absolute inset-x-0 top-5">
            <div className="quest-fish-cruise w-20 opacity-90">
              <DecorSprite id="clownfish" width={78} />
            </div>
          </div>

          {/* Mid-left open ocean wing: Friendly sea turtle gliding */}
          <div className="quest-turtle-glide absolute left-5 top-[34%] opacity-90">
            <DecorSprite id="sea_turtle" width={74} />
          </div>

          {/* Mid-right open ocean wing: Floating jellyfish */}
          <div className="quest-jelly-drift absolute right-6 top-[46%] opacity-85">
            <DecorSprite id="jellyfish" width={46} />
          </div>

          {/* Lower-left wing: Gentle bobbing seahorse */}
          <div className="quest-seahorse-bob absolute bottom-28 left-8 opacity-90">
            <DecorSprite id="seahorse" width={36} />
          </div>

          {/* Seabed bottom-left: Swaying seagrass + red coral */}
          <div className="absolute bottom-1 left-4 flex items-end gap-1 opacity-90">
            <DecorSprite id="seagrass" width={64} />
            <DecorSprite id="red_coral" width={48} />
          </div>

          {/* Seabed bottom-right: Scuttling red crab + treasure chest + seagrass */}
          <div className="quest-crab-walk absolute bottom-3 right-24 opacity-95">
            <DecorSprite id="crab" width={54} />
          </div>
          <div className="absolute bottom-1 right-4 flex items-end gap-1 opacity-90">
            <DecorSprite id="treasure_chest" width={54} />
            <DecorSprite id="seagrass" width={58} />
          </div>
        </div>

        {/* CENTER WINDING STEPPING-STONE TRAIL */}
        <div className="relative mx-auto w-full max-w-[540px]">
          {/* Smooth S-curve ocean current passing dead-center through every stone */}
          {points.length > 1 && (
            <svg
              aria-hidden="true"
              width={svgHalfW * 2}
              height={totalTrailH}
              viewBox={`0 0 ${svgHalfW * 2} ${totalTrailH}`}
              className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 overflow-visible"
            >
              {points.slice(0, -1).map((pt, idx) => {
                const nextPt = points[idx + 1];
                const midY = (pt.cy + nextPt.cy) / 2;
                const d = `M ${pt.cx} ${pt.cy} C ${pt.cx} ${midY}, ${nextPt.cx} ${midY}, ${nextPt.cx} ${nextPt.cy}`;
                // The way walked lights up: from a done stop to the route, or to another done stop above "Practise more". The way to
                // and between the extras after the route stays a faint current.
                const lit =
                  pt.stop.done &&
                  (!nextPt.stop.bonus ||
                    (nextPt.stop.done &&
                      (firstExtra < 0 || nextPt.idx < firstExtra)));
                return (
                  <g key={pt.stop.id}>
                    {lit && (
                      <path
                        d={d}
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="13"
                        strokeLinecap="round"
                        opacity="0.24"
                      />
                    )}
                    <path
                      d={d}
                      fill="none"
                      stroke={lit ? "#10b981" : "var(--line-dark)"}
                      strokeWidth={lit ? "6" : "4.5"}
                      strokeLinecap="round"
                      strokeDasharray={lit ? undefined : "2 13"}
                      opacity={lit ? 0.85 : 0.72}
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {/* STUDENT'S REAL CUSTOMIZED DOLPHIN — Anchored cleanly in open water beside the active mission (ZERO hover flicker, tap to splash & cheer!) */}
          {dolphinAnchor && (
            <div
              className="pointer-events-none absolute top-0 z-20 hidden sm:block"
              style={{
                left: `calc(50% + ${dolphinLeftPx}px)`,
                top: `${dolphinTopPx}px`,
              }}
            >
              <button
                type="button"
                onClick={triggerDolphinCheer}
                title={dolphin?.name ?? "Phin"}
                className="pointer-events-auto group relative cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-none"
              >
                {cheerIdx !== null && (
                  <span
                    key={jumpTick}
                    className="quest-pill-bob pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-extrabold text-brand-700 shadow-sm"
                  >
                    {cheers[cheerIdx]}
                  </span>
                )}
                <div className="quest-dolphin-float">
                  <div
                    key={jumpTick}
                    className={cn(jumpTick > 0 && "quest-dolphin-jump")}
                  >
                    <PondDolphin
                      species={dolphinSpecies}
                      equipment={dolphinEquip}
                      stage={dolphinStage}
                      width={136}
                      swim
                      mood={jumpTick > 0 || !allDone ? "excited" : "happy"}
                      className={cn(
                        "h-auto drop-shadow-[0_6px_12px_rgba(8,46,79,0.2)] transition-transform duration-300 group-hover:scale-105",
                        dolphinOnRight && "-scale-x-100",
                      )}
                    />
                  </div>
                </div>
              </button>
            </div>
          )}

          {/* Tactile 3D Pearl Stepping Stones — as walked: the stops done today, the open route, then the open extras; free to tap in any order, with the next stop of the route highlighted */}
          <ol className="relative z-10 m-0 flex list-none flex-col items-center p-0">
            {points.map((pt) => {
              const { stop, idx, routeNumber, isCurrent, isLast, offset } = pt;
              const Icon = ICONS[stop.icon];
              const isDone = stop.done;
              const labelOnLeft = offset > 0;

              const onActivate = () => activateStop(stop);

              return (
                <Fragment key={stop.id}>
                  {idx === firstExtra && (
                    <li
                      data-quest-extras
                      className="relative z-10 flex w-full items-center justify-center"
                      style={{ height: `${EXTRAS_GAP}px` }}
                    >
                      <span className="rounded-full border border-line bg-surface/95 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-ink-muted shadow-2xs">
                        {t("selfStudy:plan.practiseMore")}
                      </span>
                    </li>
                  )}
                  <li
                    data-quest-stop={stop.id}
                    data-quest-extra={stop.bonus ? "" : undefined}
                    data-quest-state={
                      isDone ? "done" : isCurrent ? "current" : "open"
                    }
                    className="relative flex w-full items-center justify-center"
                    style={{
                      height: `${ROW_H}px`,
                      marginTop: isCurrent
                        ? `${ACTIVE_EXTRA_TOP}px`
                        : undefined,
                    }}
                  >
                    <div
                      className="relative flex items-center justify-center"
                      style={{ transform: `translate3d(${offset}px, 0, 0)` }}
                    >
                      {/* Floating bouncing "DO NOW!" pill directly above the current stone */}
                      {isCurrent && (
                        <span className="quest-pill-bob quest-pointer-pill pointer-events-none absolute bottom-full mb-3 whitespace-nowrap rounded-xl px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide">
                          {t("dailyQuest.doNow")}
                        </span>
                      )}

                      {/* Tactile 3D Pearl Stepping Stone */}
                      <button
                        type="button"
                        onClick={onActivate}
                        aria-current={isCurrent ? "step" : undefined}
                        aria-label={`${stop.bonus ? "" : `${routeNumber}. `}${stop.title} · ${isDone ? t("dailyQuest.stepDone") : stop.hint}`}
                        className={cn(
                          "group relative grid cursor-pointer place-items-center rounded-full transition-transform duration-150 hover:-translate-y-1 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
                          isCurrent
                            ? "quest-node-current size-[76px]"
                            : isDone
                              ? "quest-node-done size-16"
                              : "quest-node-open size-16",
                        )}
                      >
                        {isCurrent && (
                          <span
                            aria-hidden="true"
                            className="quest-ring-pulse pointer-events-none absolute inset-0 rounded-full border-[3px] border-amber-400"
                          />
                        )}
                        {isDone ? (
                          <>
                            <Check
                              size={28}
                              strokeWidth={3}
                              aria-hidden="true"
                            />
                            <span
                              aria-hidden="true"
                              className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-amber-400 text-white shadow-sm"
                            >
                              <Star size={12} className="fill-current" />
                            </span>
                          </>
                        ) : (
                          <>
                            <Icon
                              size={isCurrent ? 31 : 25}
                              strokeWidth={2.3}
                              aria-hidden="true"
                            />
                            {isLast && !isCurrent && (
                              <span
                                aria-hidden="true"
                                className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full border border-line bg-surface text-amber-600 shadow-2xs"
                              >
                                <Trophy size={11} />
                              </span>
                            )}
                          </>
                        )}
                      </button>

                      {/* Crisp 2-line floating station tag beside the stone */}
                      <button
                        type="button"
                        onClick={onActivate}
                        className={cn(
                          "absolute top-1/2 -translate-y-1/2 cursor-pointer whitespace-nowrap rounded-2xl border px-3.5 py-2 text-left transition-all duration-150 hover:-translate-y-[54%]",
                          isCurrent
                            ? "border-amber-400 bg-surface shadow-sm"
                            : isDone
                              ? "border-emerald-500/35 bg-surface shadow-xs hover:border-emerald-500"
                              : "border-line bg-surface/95 shadow-2xs hover:border-brand-300",
                          labelOnLeft
                            ? "right-[calc(100%+14px)]"
                            : "left-[calc(100%+14px)]",
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-[13px] font-extrabold leading-tight text-ink">
                          {stop.title}
                        </span>
                        <span
                          className={cn(
                            // A topic or video name can be long: one line, cut with an ellipsis.
                            "mt-0.5 block max-w-[11rem] truncate text-[11px] font-semibold",
                            isCurrent
                              ? "text-amber-600"
                              : isDone
                                ? "text-emerald-600"
                                : "text-ink-muted",
                          )}
                        >
                          {isDone ? `✓ ${t("dailyQuest.stepDone")}` : stop.hint}
                        </span>
                      </button>
                    </div>
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
});
