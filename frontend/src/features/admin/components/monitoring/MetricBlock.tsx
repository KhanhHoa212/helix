import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/shared/utils";
import { Skeleton } from "./monitoringUi";

export interface Metric {
  label: string;
  value: ReactNode | null;
  unit?: string;
  note?: ReactNode;
  /** Colours the note line; "brand" reads as a link to the place that handles it. */
  noteTone?: "warning" | "danger" | "success" | "brand";
  icon?: LucideIcon;
  /** Warning and danger also fill the icon and colour the number, so a problem stands out from a plain count. */
  iconTone?: "brand" | "warning" | "danger" | "success";
  onClick?: () => void;
}

const NOTE_TONE = {
  warning: "text-amber-700",
  danger: "text-red-700",
  success: "text-emerald-700",
  brand: "text-brand-700",
} as const;

const ICON_TONE = {
  brand: "bg-brand-50 text-brand-700",
  warning: "bg-amber-500 text-white",
  danger: "bg-red-600 text-white",
  success: "bg-emerald-50 text-emerald-700",
} as const;

const VALUE_TONE = {
  brand: "text-[var(--blue-950)]",
  warning: "text-amber-700",
  danger: "text-red-700",
  success: "text-[var(--blue-950)]",
} as const;

/**
 * One strip divided into 4 metrics (2×2 on mobile, 4-across on desktop). Each reads as icon, name, number, then what
 * it means; clicking an interactive metric jumps to the view that handles it.
 */
export function MetricBlock({ items }: { items: Metric[] }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[22px] border border-[var(--blue-100)] bg-[var(--blue-100)] shadow-[0_3px_14px_rgb(8_47_73/5%)] lg:grid-cols-4">
      {items.map((item) => {
        const Icon = item.icon;
        const tone = item.iconTone ?? "brand";
        const interactive = typeof item.onClick === "function";
        const content = (
          <>
            {Icon && (
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl transition-transform duration-150 motion-reduce:transition-none",
                  ICON_TONE[tone],
                  interactive && "group-hover/kpi:scale-105",
                )}
              >
                <Icon size={19} aria-hidden="true" />
              </span>
            )}
            <span className="block min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-snug text-ink-muted">
                {item.label}
              </span>
              {item.value === null ? (
                <Skeleton className="mt-2 h-7 w-16" />
              ) : (
                <span
                  className={cn(
                    "mt-1.5 block text-[1.75rem] font-extrabold leading-none tracking-tight tabular-nums",
                    VALUE_TONE[tone],
                  )}
                >
                  {item.value}
                  {item.unit && (
                    <span className="ml-1 text-base font-semibold text-ink-subtle">
                      {item.unit}
                    </span>
                  )}
                </span>
              )}
              {item.note !== undefined && (
                <span
                  className={cn(
                    "mt-2 flex items-center gap-1 text-xs font-medium",
                    item.noteTone ? NOTE_TONE[item.noteTone] : "text-ink-subtle",
                  )}
                >
                  <span className="min-w-0 text-pretty">{item.note}</span>
                  {interactive && (
                    <ChevronRight
                      size={13}
                      aria-hidden="true"
                      className="shrink-0 opacity-60 transition-all duration-150 group-hover/kpi:translate-x-0.5 group-hover/kpi:opacity-100 motion-reduce:transition-none"
                    />
                  )}
                </span>
              )}
            </span>
          </>
        );

        const baseCls =
          "group/kpi flex min-w-0 flex-col items-start gap-3 bg-white p-4 text-left transition-colors duration-150 motion-reduce:transition-none sm:flex-row sm:gap-3.5 sm:p-5";

        return interactive ? (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className={cn(
              baseCls,
              "cursor-pointer hover:bg-[var(--blue-50)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500",
            )}
          >
            {content}
          </button>
        ) : (
          <div key={item.label} className={baseCls}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
