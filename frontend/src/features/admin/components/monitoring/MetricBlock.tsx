import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/shared/utils";
import { Skeleton } from "./monitoringUi";

export interface Metric {
  label: string;
  value: ReactNode | null;
  unit?: string;
  note?: ReactNode;
  /** Colours only the note line; the number keeps the main text colour. */
  noteTone?: "warning" | "danger" | "success";
  icon?: LucideIcon;
  iconTone?: "brand" | "warning" | "danger" | "success";
  onClick?: () => void;
}

const NOTE_TONE = {
  warning: "text-amber-700",
  danger: "text-red-700",
  success: "text-emerald-700",
} as const;

const ICON_TONE = {
  brand: "bg-brand-50 text-brand-700",
  warning: "bg-amber-50 text-amber-700",
  danger: "bg-red-50 text-red-700",
  success: "bg-emerald-50 text-emerald-700",
} as const;

/**
 * One hairline glass strip divided into 4 metrics (2×2 on mobile, 4-across on desktop).
 * Clicking any interactive metric jumps directly to the matching operational view.
 */
export function MetricBlock({ items }: { items: Metric[] }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-[0_3px_14px_rgb(8_47_73/5%)] backdrop-blur-md lg:grid-cols-4">
      {items.map((item) => {
        const Icon = item.icon;
        const interactive = typeof item.onClick === "function";
        const content = (
          <>
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-ink-muted">{item.label}</p>
              {Icon && (
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg transition-transform duration-150 motion-reduce:transition-none",
                    ICON_TONE[item.iconTone ?? "brand"],
                    interactive && "group-hover/kpi:scale-105",
                  )}
                >
                  <Icon size={15} aria-hidden="true" />
                </span>
              )}
            </div>
            {item.value === null ? (
              <Skeleton className="mt-2 h-6 w-16" />
            ) : (
              <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums text-ink sm:text-2xl">
                {item.value}
                {item.unit && (
                  <span className="ml-1 text-base font-medium text-ink-subtle">
                    {item.unit}
                  </span>
                )}
              </p>
            )}
            {item.note !== undefined && (
              <p
                className={cn(
                  "mt-1 flex items-center gap-1 truncate text-xs",
                  item.noteTone ? NOTE_TONE[item.noteTone] : "text-ink-subtle",
                )}
              >
                <span className="min-w-0 truncate">{item.note}</span>
                {interactive && (
                  <ChevronRight
                    size={12}
                    aria-hidden="true"
                    className="shrink-0 opacity-0 transition-all duration-150 group-hover/kpi:translate-x-0.5 group-hover/kpi:opacity-100 motion-reduce:transition-none"
                  />
                )}
              </p>
            )}
          </>
        );

        const baseCls =
          "group/kpi row-span-3 grid min-w-0 grid-rows-subgrid content-start bg-white/90 p-4 text-left transition-colors duration-150 motion-reduce:transition-none sm:p-5";

        return interactive ? (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className={cn(baseCls, "cursor-pointer hover:bg-brand-50")}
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
