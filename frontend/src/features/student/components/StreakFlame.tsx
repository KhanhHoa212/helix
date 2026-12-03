import { useId } from "react";
import { cn } from "@/shared/utils/cn";

/**
 * Multi-layered vector flame with expressive organic dance, pulsing inner core,
 * glowing halo, and rising ember sparks. Respects `prefers-reduced-motion`.
 */
export function StreakFlame({
  size = 28,
  active = true,
  className,
}: {
  size?: number;
  active?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const outerGrad = `flame-outer-${uid}`;
  const innerGrad = `flame-inner-${uid}`;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "streak-flame-root relative inline-flex shrink-0 items-center justify-center overflow-visible",
        active && "streak-flame-active",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <span
        className={cn(
          "streak-flame-aura pointer-events-none absolute -inset-1 rounded-full blur-[5px]",
          active ? "bg-amber-400/55" : "bg-orange-300/35",
        )}
      />
      <svg
        viewBox="0 0 32 32"
        width={size}
        height={size}
        className="relative overflow-visible"
        fill="none"
      >
        <defs>
          <linearGradient
            id={outerGrad}
            x1="16"
            y1="2"
            x2="16"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={active ? "#fde047" : "#fed7aa"} />
            <stop offset="48%" stopColor={active ? "#ff8754" : "#fb923c"} />
            <stop offset="100%" stopColor={active ? "#d95324" : "#ea580c"} />
          </linearGradient>
          <linearGradient
            id={innerGrad}
            x1="16"
            y1="11"
            x2="16"
            y2="28"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="52%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#ffedd5" />
          </linearGradient>
        </defs>

        {/* Outer sculpted flame */}
        <path
          className="streak-flame-outer"
          d="M16.6 2.8c.3 3.9-2.4 6.2-3.6 8.8-.7 1.7-.6 3.4.3 4.5-1-.8-1.5-2.2-1.6-3.5-2.6 1.9-4.5 5-4.5 8.5 0 5 3.9 8.8 8.9 8.8s8.7-3.7 8.7-8.6c0-3.6-1.8-6.5-3.8-8.7-.2 1.5-.9 2.7-2 3.4.6-1.8.3-4-.5-6-.9-2.2-1.6-4.2-1.9-7.2Z"
          fill={`url(#${outerGrad})`}
        />

        {/* Warm glowing inner core */}
        <path
          className="streak-flame-core"
          d="M16.1 13.4c.2 2.1-.9 3.5-1.5 5-.4 1.1-.2 2.3.3 3-.5-.5-.8-1.3-.8-2.2-1.3 1-2.2 2.6-2.2 4.4 0 2.5 1.9 4.4 4.2 4.4 2.4 0 4.2-1.9 4.2-4.4 0-2.1-1-3.9-2.2-5.2-.1.8-.5 1.5-1 1.9.2-1.2 0-2.5-.5-3.8-.3-.8-.5-1.8-.5-3.1Z"
          fill={`url(#${innerGrad})`}
        />

        {/* Expressive rising ember sparks */}
        <circle
          className="streak-flame-spark streak-flame-spark-a"
          cx="10.5"
          cy="10.5"
          r={active ? "1.7" : "1.2"}
          fill="#fde047"
        />
        <circle
          className="streak-flame-spark streak-flame-spark-b"
          cx="22"
          cy="11.5"
          r={active ? "1.45" : "1"}
          fill="#fed7aa"
        />
        {active && (
          <circle
            className="streak-flame-spark streak-flame-spark-c"
            cx="16"
            cy="7"
            r="1.35"
            fill="#ffffff"
          />
        )}
      </svg>
      <style>{`
        .streak-flame-outer,
        .streak-flame-core {
          transform-box: fill-box;
          transform-origin: 50% 92%;
        }
        @media (prefers-reduced-motion: no-preference) {
          .streak-flame-outer {
            animation: helix-flame-sway 1.45s ease-in-out infinite;
          }
          .streak-flame-core {
            animation: helix-flame-pulse 1.05s ease-in-out infinite;
          }
          .streak-flame-aura {
            animation: helix-flame-aura 1.7s ease-in-out infinite;
          }
          .streak-flame-active .streak-flame-outer {
            animation-duration: 1.15s;
          }
          .streak-flame-active .streak-flame-core {
            animation-duration: 0.85s;
          }
          .streak-flame-spark-a {
            animation: helix-flame-spark-left 1.6s ease-out infinite;
          }
          .streak-flame-spark-b {
            animation: helix-flame-spark-right 1.9s ease-out 0.55s infinite;
          }
          .streak-flame-spark-c {
            animation: helix-flame-spark-center 1.45s ease-out 0.9s infinite;
          }
        }
        @keyframes helix-flame-sway {
          0%, 100% { transform: scale(1, 0.97) rotate(-5.5deg) skewX(-3deg); }
          35% { transform: scale(0.93, 1.1) rotate(5deg) skewX(4deg); }
          68% { transform: scale(1.07, 0.94) rotate(-3deg) skewX(-2deg); }
        }
        @keyframes helix-flame-pulse {
          0%, 100% { transform: scale(0.86, 0.9) translateY(0.8px); opacity: 0.88; }
          50% { transform: scale(1.14, 1.16) translateY(-1.4px); opacity: 1; }
        }
        @keyframes helix-flame-aura {
          0%, 100% { transform: scale(0.85); opacity: 0.4; }
          50% { transform: scale(1.36); opacity: 0.9; }
        }
        @keyframes helix-flame-spark-left {
          0% { transform: translate(2px, 5px) scale(0.5); opacity: 0; }
          22% { opacity: 1; }
          100% { transform: translate(-4px, -13px) scale(0.2); opacity: 0; }
        }
        @keyframes helix-flame-spark-right {
          0% { transform: translate(-2px, 5px) scale(0.5); opacity: 0; }
          25% { opacity: 0.95; }
          100% { transform: translate(4px, -14px) scale(0.2); opacity: 0; }
        }
        @keyframes helix-flame-spark-center {
          0% { transform: translate(0, 4px) scale(0.55); opacity: 0; }
          20% { opacity: 1; }
          100% { transform: translate(-1.5px, -15px) scale(0.15); opacity: 0; }
        }
      `}</style>
    </span>
  );
}
