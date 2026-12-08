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
    elevation: string;
    badge: string;
  }
> = {
  amber: {
    container: "bg-amber-950/75",
    border: "border-amber-400/70",
    elevation: "shadow-md ring-1 ring-amber-300/20",
    badge: "bg-amber-400/20 border-amber-300/40 text-amber-100",
  },
  orange: {
    container: "bg-orange-950/75",
    border: "border-orange-400/70",
    elevation: "shadow-md ring-1 ring-orange-300/20",
    badge: "bg-orange-400/20 border-orange-300/40 text-orange-100",
  },
  emerald: {
    container: "bg-emerald-950/75",
    border: "border-emerald-400/70",
    elevation: "shadow-md ring-1 ring-emerald-300/20",
    badge: "bg-emerald-400/20 border-emerald-300/40 text-emerald-100",
  },
  sky: {
    container: "bg-sky-950/75",
    border: "border-sky-400/70",
    elevation: "shadow-md ring-1 ring-sky-300/20",
    badge: "bg-sky-400/20 border-sky-300/40 text-sky-100",
  },
  violet: {
    container: "bg-violet-950/75",
    border: "border-violet-400/70",
    elevation: "shadow-md ring-1 ring-violet-300/20",
    badge: "bg-violet-400/20 border-violet-300/40 text-violet-100",
  },
  rose: {
    container: "bg-rose-950/75",
    border: "border-rose-400/70",
    elevation: "shadow-md ring-1 ring-rose-300/20",
    badge: "bg-rose-400/20 border-rose-300/40 text-rose-100",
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
        className={`relative flex items-center justify-center border-2 transition-transform ${
          tSize.box
        } ${tSize.round} ${tTheme.container} ${tTheme.border} ${tTheme.elevation} ${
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
