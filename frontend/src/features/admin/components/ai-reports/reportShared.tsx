import { ArrowDown, ArrowUp, Minus, type LucideIcon } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";

export const PERIODS = ["7", "30", "90", "365"] as const;
export type Period = (typeof PERIODS)[number];
export type ReportFilters = { days: Period };
export const FILTER_PARSERS = {
  days: (raw: string | null): Period =>
    PERIODS.find((period) => period === raw) ?? "30",
};
export const FILTER_DEFAULTS: ReportFilters = { days: "30" };

/** Chart colors are CSS variables so every theme (light, paper, dusk, lagoon) maps them. */
export const CHART = {
  brand: "var(--chart-1)",
  success: "var(--chart-3)",
  danger: "var(--tone-critical-fill)",
  grid: "var(--line)",
  axis: "var(--ink-3)",
  cursor: "var(--blue-50)",
  selected: "var(--blue-100)",
  input: "var(--chart-1)",
  output: "var(--blue-300)",
  thinking: "var(--chart-4)",
};
export const AXIS_TICK = { fontSize: 11, fill: CHART.axis };

/** Large token counts as 2.1M / 380K. */
export const formatCompact = (value: number): string =>
  formatNumber(value, { notation: "compact", maximumFractionDigits: 1 });

export type DeltaGood = "up" | "down" | null;

/** One headline number with the change against the previous period of the same length. */
export interface Kpi {
  key: string;
  label: string;
  icon: LucideIcon;
  value: string;
  current: number | null;
  previous: number | null;
  /** Which direction is an improvement; null when neither is clearly better (the delta stays neutral). */
  good: DeltaGood;
  format: (value: number) => string;
}

export function Delta({ kpi }: { kpi: Kpi }) {
  const { t } = useTranslation("classAssistant");
  const { current, previous, good, format } = kpi;
  if (current === null || previous === null) {
    return (
      <span className="text-xs text-ink-subtle">
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("report.deltaNone")}</span>
      </span>
    );
  }
  const diff = current - previous;
  const direction = diff === 0 ? "same" : diff > 0 ? "up" : "down";
  const improved =
    good === null || direction === "same" ? null : direction === good;
  const Icon =
    direction === "up" ? ArrowUp : direction === "down" ? ArrowDown : Minus;
  const value = format(Math.abs(diff));
  const label =
    direction === "same"
      ? t("report.deltaSame")
      : t(direction === "up" ? "report.deltaUp" : "report.deltaDown", {
          value,
        });
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-semibold",
        improved === null && "text-ink-muted",
        improved === true && "text-emerald-700",
        improved === false && "text-red-700",
      )}
      title={label}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span aria-hidden="true">{direction === "same" ? "0" : value}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function KpiTile({ kpi }: { kpi: Kpi }) {
  const Icon = kpi.icon;
  return (
    <div
      className="rounded-md border border-line bg-white px-4 py-3"
      role="listitem"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold text-ink-muted">{kpi.label}</div>
        <Icon className="h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
      </div>
      <div className="mt-1.5 text-2xl font-extrabold leading-none tabular-nums text-brand-900">
        {kpi.value}
      </div>
      <div className="mt-2">
        <Delta kpi={kpi} />
      </div>
    </div>
  );
}

/** Loose translator for keys built at runtime (feature names, status, error codes). */
export type LooseT = (key: string, options?: Record<string, unknown>) => string;
