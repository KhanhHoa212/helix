import type { LucideIcon } from "lucide-react";
import { cn } from "@/shared/utils/cn";

export type SectionPillTone =
  | "brand"
  | "sky"
  | "amber"
  | "cyan"
  | "emerald"
  | "rose"
  | "slate";

export interface SectionPillItem<T extends string = string> {
  key: T;
  label: string;
  icon: LucideIcon;
  tone: SectionPillTone;
  count?: number | string | null;
}

const TONE_STYLES: Record<
  SectionPillTone,
  { iconBg: string; activePill: string }
> = {
  brand: {
    iconBg: "bg-brand-600 text-white",
    activePill: "border-brand-300 bg-brand-50 text-brand-800",
  },
  sky: {
    iconBg: "bg-sky-600 text-white",
    activePill: "border-sky-300 bg-sky-50 text-sky-800",
  },
  amber: {
    iconBg: "bg-amber-500 text-white",
    activePill: "border-amber-300 bg-amber-50 text-amber-800",
  },
  cyan: {
    iconBg: "bg-cyan-600 text-white",
    activePill: "border-cyan-300 bg-cyan-50 text-cyan-800",
  },
  emerald: {
    iconBg: "bg-emerald-600 text-white",
    activePill: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  rose: {
    iconBg: "bg-rose-600 text-white",
    activePill: "border-rose-300 bg-rose-50 text-rose-800",
  },
  slate: {
    iconBg: "bg-slate-600 text-white",
    activePill: "border-slate-300 bg-slate-100 text-slate-800",
  },
};

export interface SectionPillTabsProps<T extends string = string> {
  items: ReadonlyArray<SectionPillItem<T>>;
  active: T;
  onChange: (key: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Shared vibrant squircle-icon pill navigation bar (1:1 parity with Student workspace).
 */
export function SectionPillTabs<T extends string = string>({
  items,
  active,
  onChange,
  ariaLabel,
  disabled = false,
  className,
}: SectionPillTabsProps<T>) {
  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "scrollbar-none flex min-w-0 items-center gap-2 overflow-x-auto pb-1",
        className,
      )}
    >
      {items.map(({ key, label, icon: Icon, tone, count }) => {
        const isActive = active === key;
        const styles = TONE_STYLES[tone];
        return (
          <button
            key={key}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            onClick={() => onChange(key)}
            className={cn(
              "inline-flex h-12 shrink-0 items-center gap-2.5 rounded-2xl border px-3 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60",
              isActive
                ? cn(styles.activePill, "shadow-xs")
                : "border-line bg-surface text-ink hover:bg-surface-hover",
            )}
          >
            <span
              className={cn(
                "grid h-8 w-8 shrink-0 place-items-center rounded-xl",
                styles.iconBg,
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="whitespace-nowrap">{label}</span>
            {count !== undefined && count !== null && count !== "" ? (
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold tabular-nums text-ink-muted">
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
