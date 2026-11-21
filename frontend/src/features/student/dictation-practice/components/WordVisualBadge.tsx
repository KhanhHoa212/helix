import { useTranslation } from "@/shared/i18n";
import type { WordVisualCategoryKey, WordVisualTheme } from "../utils/wordVisuals";

export interface WordVisualBadgeProps {
  icon: string;
  theme?: WordVisualTheme;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  categoryKey?: WordVisualCategoryKey;
  categoryLabel?: string;
  pulse?: boolean;
  className?: string;
}

const THEME_STYLES: Record<
  WordVisualTheme,
  {
    container: string;
    border: string;
    glow: string;
    badge: string;
  }
> = {
  amber: {
    container: "bg-gradient-to-br from-amber-500/20 via-amber-950/40 to-slate-950/80",
    border: "border-amber-400/60",
    glow: "shadow-[0_0_20px_rgba(251,191,36,0.35)]",
    badge: "bg-amber-400/20 border-amber-300/40 text-amber-200",
  },
  orange: {
    container: "bg-gradient-to-br from-orange-500/20 via-orange-950/40 to-slate-950/80",
    border: "border-orange-400/60",
    glow: "shadow-[0_0_20px_rgba(249,115,22,0.35)]",
    badge: "bg-orange-400/20 border-orange-300/40 text-orange-200",
  },
  emerald: {
    container: "bg-gradient-to-br from-emerald-500/20 via-emerald-950/40 to-slate-950/80",
    border: "border-emerald-400/60",
    glow: "shadow-[0_0_20px_rgba(52,211,153,0.35)]",
    badge: "bg-emerald-400/20 border-emerald-300/40 text-emerald-200",
  },
  sky: {
    container: "bg-gradient-to-br from-sky-500/20 via-sky-950/40 to-slate-950/80",
    border: "border-sky-400/60",
    glow: "shadow-[0_0_20px_rgba(56,189,248,0.35)]",
    badge: "bg-sky-400/20 border-sky-300/40 text-sky-200",
  },
  violet: {
    container: "bg-gradient-to-br from-violet-500/20 via-violet-950/40 to-slate-950/80",
    border: "border-violet-400/60",
    glow: "shadow-[0_0_20px_rgba(167,139,250,0.35)]",
    badge: "bg-violet-400/20 border-violet-300/40 text-violet-200",
  },
  rose: {
    container: "bg-gradient-to-br from-rose-500/20 via-rose-950/40 to-slate-950/80",
    border: "border-rose-400/60",
    glow: "shadow-[0_0_20px_rgba(244,63,94,0.35)]",
    badge: "bg-rose-400/20 border-rose-300/40 text-rose-200",
  },
};

const SIZE_STYLES: Record<
  "xs" | "sm" | "md" | "lg" | "xl",
  { box: string; icon: string; round: string }
> = {
  xs: { box: "h-6 w-6", icon: "text-xs", round: "rounded-lg" },
  sm: { box: "h-8 w-8", icon: "text-sm", round: "rounded-xl" },
  md: { box: "h-11 w-11", icon: "text-xl", round: "rounded-2xl" },
  lg: { box: "h-14 w-14", icon: "text-3xl", round: "rounded-2xl" },
  xl: { box: "h-20 w-20", icon: "text-4xl", round: "rounded-3xl" },
};

export function WordVisualBadge({
  icon,
  theme = "amber",
  size = "md",
  categoryKey,
  categoryLabel,
  pulse = false,
  className = "",
}: WordVisualBadgeProps) {
  const { t } = useTranslation();
  const tTheme = THEME_STYLES[theme] ?? THEME_STYLES.amber;
  const tSize = SIZE_STYLES[size] ?? SIZE_STYLES.md;

  const displayCategory =
    categoryKey != null
      ? t(`dictation.shooter.categories.${categoryKey}`, { defaultValue: "" })
      : categoryLabel;

  return (
    <div className={`relative inline-flex flex-col items-center gap-1.5 ${className}`}>
      <div
        className={`relative flex items-center justify-center border-2 backdrop-blur-md transition-transform ${
          tSize.box
        } ${tSize.round} ${tTheme.container} ${tTheme.border} ${tTheme.glow} ${
          pulse ? "animate-pulse" : ""
        }`}
      >
        <span
          className={`select-none filter drop-shadow-md leading-none ${tSize.icon}`}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>

      {displayCategory && (size === "lg" || size === "xl") && (
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${tTheme.badge}`}
        >
          {displayCategory}
        </span>
      )}
    </div>
  );
}
