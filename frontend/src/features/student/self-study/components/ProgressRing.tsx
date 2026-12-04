import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

export interface ProgressRingProps {
  /** Progress percentage from 0 to 100. */
  percent: number;
  size?: number;
  strokeWidth?: number;
  trackClassName?: string;
  fillClassName?: string;
  className?: string;
  label?: string;
  children?: ReactNode;
}

/**
 * Crisp, accessible circular progress ring built with pure SVG.
 * Animates smoothly via stroke-dashoffset while respecting prefers-reduced-motion.
 */
export function ProgressRing({
  percent,
  size = 76,
  strokeWidth = 6,
  trackClassName = "stroke-white/20",
  fillClassName = "stroke-emerald-400",
  className,
  label,
  children,
}: ProgressRingProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      role={label ? "progressbar" : undefined}
      aria-label={label}
      aria-valuenow={label ? clamped : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      className={cn(
        "relative inline-grid shrink-0 place-items-center",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClassName}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn(
            "transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none",
            fillClassName,
          )}
        />
      </svg>
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </div>
      )}
    </div>
  );
}
