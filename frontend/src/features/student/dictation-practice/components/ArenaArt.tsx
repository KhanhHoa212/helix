import { memo } from "react";
import type { ShooterSubMode } from "../utils/wordShooterTargets";

interface ArenaBackdropProps {
  subMode: ShooterSubMode;
  lanePositions: readonly number[];
}

/**
 * Clean, layered ocean-sky vector backdrop with subtle lane guides so falling
 * words read clearly across every mode without noisy AI neon clutter.
 */
export const ArenaBackdrop = memo(function ArenaBackdrop({
  subMode,
  lanePositions,
}: ArenaBackdropProps) {
  const accentWave =
    subMode === "sound"
      ? "#f59e0b"
      : subMode === "meaning"
        ? "#38bdf8"
        : "#fb923c";

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Crisp minimal star & bubble specks */}
      <svg
        viewBox="0 0 1200 560"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id="arenaSkyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#09223a" />
            <stop offset="58%" stopColor="#0d3357" />
            <stop offset="100%" stopColor="#081d33" />
          </linearGradient>
          <linearGradient id="arenaHorizonGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#134b7a" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#061729" stopOpacity="0.88" />
          </linearGradient>
        </defs>

        <rect width="1200" height="560" fill="url(#arenaSkyGrad)" />

        {/* Subtle rain-lane guide lines */}
        {lanePositions.map((pct) => (
          <line
            key={pct}
            x1={(pct / 100) * 1200}
            y1="56"
            x2={(pct / 100) * 1200}
            y2="480"
            stroke="#bae6fd"
            strokeOpacity="0.06"
            strokeWidth="1.5"
            strokeDasharray="6 10"
          />
        ))}

        {/* Calm ambient stars & water specks */}
        <circle cx="140" cy="88" r="1.8" fill="#e0f2fe" opacity="0.5" />
        <circle cx="290" cy="136" r="1.4" fill="#fde68a" opacity="0.45" />
        <circle cx="470" cy="72" r="2" fill="#ffffff" opacity="0.4" />
        <circle cx="690" cy="112" r="1.6" fill="#bae6fd" opacity="0.5" />
        <circle cx="880" cy="84" r="2" fill="#fef08a" opacity="0.45" />
        <circle cx="1040" cy="148" r="1.6" fill="#ffffff" opacity="0.4" />
        <circle cx="220" cy="270" r="1.5" fill="#7dd3fc" opacity="0.28" />
        <circle cx="960" cy="295" r="1.8" fill="#7dd3fc" opacity="0.28" />

        {/* Soft layered sea ridges along the bottom defense zone */}
        <path
          d="M0 440 Q 220 402 440 434 T 880 426 T 1200 436 L 1200 560 L 0 560 Z"
          fill="url(#arenaHorizonGrad)"
        />
        <path
          d="M0 470 Q 300 446 600 468 T 1200 460"
          fill="none"
          stroke={accentWave}
          strokeOpacity="0.22"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
});

/**
 * Hand-crafted cel-shaded asteroid/comet illustration for Meteor choice mode.
 */
export const MeteorRockSvg = memo(function MeteorRockSvg({
  highlighted = false,
}: {
  highlighted?: boolean;
}) {
  return (
    <svg
      className="h-14 w-14 sm:h-16 sm:w-16"
      viewBox="0 0 100 112"
      fill="none"
      aria-hidden="true"
    >
      {/* Crisp cel-shaded comet trail */}
      <path
        d="M35 28 L46 4 L52 22 L64 8 L66 32 Z"
        fill="#fb923c"
        opacity="0.85"
      />
      <path
        d="M42 28 L49 11 L55 24 L60 15 L61 31 Z"
        fill="#fde047"
        opacity="0.9"
      />

      {/* Asteroid body */}
      <path
        d="M50 22 C74 22 88 38 86 60 C84 81 70 96 48 94 C26 92 14 78 16 56 C18 36 30 22 50 22 Z"
        fill="#78716c"
        stroke={highlighted ? "#fde047" : "#f59e0b"}
        strokeWidth={highlighted ? "3.5" : "2.5"}
      />
      {/* Shadow crescent */}
      <path
        d="M48 94 C70 96 84 81 86 60 C76 68 62 78 48 94 Z"
        fill="#57534e"
      />
      {/* Rim highlight */}
      <path
        d="M27 42 C32 32 41 28 52 28"
        stroke="#d6d3d1"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Craters */}
      <circle
        cx="37"
        cy="48"
        r="8"
        fill="#57534e"
        stroke="#44403c"
        strokeWidth="1.5"
      />
      <circle
        cx="64"
        cy="52"
        r="10"
        fill="#57534e"
        stroke="#44403c"
        strokeWidth="1.5"
      />
      <circle
        cx="48"
        cy="74"
        r="6.5"
        fill="#57534e"
        stroke="#44403c"
        strokeWidth="1.5"
      />
    </svg>
  );
});

/**
 * Clean vector launcher turret sitting on the bottom defense line.
 */
export const DolphinLauncherSvg = memo(function DolphinLauncherSvg({
  subMode,
}: {
  subMode: ShooterSubMode;
}) {
  if (subMode === "sound") {
    return (
      <svg viewBox="0 0 56 56" className="h-13 w-13" fill="none" aria-hidden="true">
        <circle
          cx="28"
          cy="28"
          r="23"
          fill="#f59e0b"
          stroke="#fef3c7"
          strokeWidth="2.5"
        />
        <circle cx="28" cy="28" r="18" fill="#fbbf24" />
        {/* Acoustic wave speaker glyph */}
        <path
          d="M17 24 H22 L29 18 V38 L22 32 H17 Z"
          fill="#78350f"
        />
        <path
          d="M33 23 C35.5 25.5 35.5 30.5 33 33"
          stroke="#78350f"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M37 19.5 C41 24 41 32 37 36.5"
          stroke="#78350f"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 56 56" className="h-14 w-14" fill="none" aria-hidden="true">
      {/* Side stabilizers */}
      <path
        d="M12 43 C8 33 10 27 18 25 L20 37 Z"
        fill="#0284c7"
        stroke="#bae6fd"
        strokeWidth="1.5"
      />
      <path
        d="M44 43 C48 33 46 27 38 25 L36 37 Z"
        fill="#0284c7"
        stroke="#bae6fd"
        strokeWidth="1.5"
      />
      {/* Hydrodynamic hull */}
      <path
        d="M28 5 C21 15 18 29 18 46 C24 42 32 42 38 46 C38 29 35 15 28 5 Z"
        fill="#0ea5e9"
        stroke="#e0f2fe"
        strokeWidth="2"
      />
      {/* Cannon muzzle */}
      <rect
        x="25"
        y="3"
        width="6"
        height="10"
        rx="2"
        fill="#38bdf8"
        stroke="#f0f9ff"
        strokeWidth="1.2"
      />
      {/* Cockpit core */}
      <circle cx="28" cy="28" r="6.5" fill="#0369a1" />
      <circle cx="28" cy="28" r="4" fill="#fde047" />
      <circle cx="26.5" cy="26.5" r="1.4" fill="#ffffff" />
    </svg>
  );
});

/**
 * Clean vector Phin dolphin badge for combo cheer callouts.
 */
export const DolphinBadgeSvg = memo(function DolphinBadgeSvg() {
  return (
    <svg viewBox="0 0 56 56" className="h-full w-full" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="52" height="52" rx="14" fill="#0284c7" />
      <path
        d="M12 36 C15 21 27 14 40 16 C43 17 46 21 47 24 C42 25 39 24 37 23 C36 28 32 33 26 35 L23 43 L19 36 C16 37 13 37 12 36 Z"
        fill="#e0f2fe"
      />
      <path
        d="M27 16 L31 9 L34 16 Z"
        fill="#7dd3fc"
      />
      <circle cx="38.5" cy="20" r="1.8" fill="#0f172a" />
      <circle cx="39.2" cy="19.4" r="0.6" fill="#ffffff" />
      <path
        d="M40 24.5 Q42.5 26 44.5 24"
        stroke="#0284c7"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
});
