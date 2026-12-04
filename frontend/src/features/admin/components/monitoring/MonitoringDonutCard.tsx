import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, X } from "lucide-react";
import { Cell, Pie, PieChart, Sector } from "recharts";
import type { PieSectorShapeProps } from "recharts/types/polar/Pie";
import { cn } from "@/shared/utils";
import { Skeleton } from "./monitoringUi";

export interface DonutDetailItem {
  id: string;
  label: string;
  sublabel?: string;
  value?: ReactNode;
  tone?: "danger" | "warning" | "success" | "neutral";
  to?: string;
  onClick?: () => void;
}

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  /** CSS colour or variable, e.g. `var(--chart-1)` or `#0d79c7`. */
  color: string;
  /** Optional secondary note shown when this slice is inspected. */
  hint?: string;
  detailItems?: DonutDetailItem[];
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}

const ITEM_TONE = {
  danger: "text-red-700 bg-red-50 border-red-200",
  warning: "text-amber-800 bg-amber-50 border-amber-200",
  success: "text-emerald-700 bg-emerald-50 border-emerald-200",
  neutral: "text-ink-muted bg-slate-100 border-line",
} as const;

/**
 * Interactive glass Donut card backed by Recharts.
 * - Hovering a slice or legend row smoothly highlights both in lockstep and previews its share inside the ring.
 * - Clicking any slice or row pins an inline drill-down panel with exact items and action links.
 */
export function MonitoringDonutCard({
  title,
  description,
  totalLabel,
  segments,
  loading,
  emptyTitle,
  emptyBody,
  closeLabel,
  inspectHint,
  className,
}: {
  title: string;
  description?: string;
  totalLabel: string;
  segments: DonutSegment[];
  loading?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  closeLabel?: string;
  inspectHint?: string;
  className?: string;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const nonZero = segments.filter((s) => s.value > 0);
  const activeKey = hoveredKey ?? selectedKey;
  const activeSeg = segments.find((s) => s.key === activeKey) ?? null;
  const selectedSeg = segments.find((s) => s.key === selectedKey) ?? null;

  const activeShare =
    activeSeg && total > 0 ? Math.round((activeSeg.value / total) * 100) : null;

  const toggleSelect = (key: string, value: number) => {
    if (value <= 0) return;
    setSelectedKey((prev) => (prev === key ? null : key));
  };

  const renderShape = (props: PieSectorShapeProps) => {
    const segKey = (props.payload as DonutSegment | undefined)?.key;
    const isThisActive = activeKey !== null && segKey === activeKey;
    const isDimmed = activeKey !== null && !isThisActive;
    const baseOuter = props.outerRadius ?? 70;
    const inner = props.innerRadius ?? 50;

    return (
      <g style={{ cursor: "pointer" }}>
        {isThisActive && (
          <Sector
            cx={props.cx}
            cy={props.cy}
            innerRadius={baseOuter + 1}
            outerRadius={baseOuter + 7}
            startAngle={props.startAngle}
            endAngle={props.endAngle}
            fill={props.fill}
            fillOpacity={0.22}
          />
        )}
        <Sector
          cx={props.cx}
          cy={props.cy}
          innerRadius={isThisActive ? inner - 1 : inner}
          outerRadius={isThisActive ? baseOuter + 4 : baseOuter}
          startAngle={props.startAngle}
          endAngle={props.endAngle}
          fill={props.fill}
          fillOpacity={isDimmed ? 0.34 : 1}
          stroke="var(--surface)"
          strokeWidth={2}
        />
      </g>
    );
  };

  return (
    <section
      className={cn(
        "group/card flex min-w-0 flex-col rounded-2xl border border-line bg-white p-4 transition-colors duration-200 hover:border-brand-200 motion-reduce:transition-none sm:p-5 [&_*]:outline-none",
        className,
      )}
    >
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-[150px] flex-1">
          <h2 className="text-balance text-base font-semibold text-ink">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-pretty text-xs text-ink-muted">
              {description}
            </p>
          )}
        </div>
        {selectedSeg ? (
          <button
            type="button"
            onClick={() => setSelectedKey(null)}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 text-xs font-medium text-brand-800 transition-colors hover:bg-brand-100"
            aria-label={closeLabel ?? "Clear selection"}
          >
            <span className="max-w-28 truncate">{selectedSeg.label}</span>
            <X size={12} aria-hidden="true" />
          </button>
        ) : (
          inspectHint &&
          total > 0 && (
            <span className="hidden max-w-full truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-ink-subtle xl:inline-block">
              {inspectHint}
            </span>
          )
        )}
      </header>

      {loading ? (
        <div
          aria-busy="true"
          className="flex flex-1 flex-col items-center gap-4 py-2"
        >
          <Skeleton className="size-40 rounded-full" />
          <div className="w-full space-y-2.5">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        </div>
      ) : total === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center">
          <div className="relative grid size-36 place-items-center">
            <svg viewBox="0 0 160 160" className="size-36" aria-hidden="true">
              <circle
                cx="80"
                cy="80"
                r="58"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="16"
              />
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold tabular-nums text-ink">
                0
              </span>
              <span className="text-xs text-ink-subtle">{totalLabel}</span>
            </div>
          </div>
          <div className="max-w-xs">
            <p className="text-sm font-medium text-ink">{emptyTitle ?? "0"}</p>
            {emptyBody && (
              <p className="mt-1 text-pretty text-xs text-ink-muted">
                {emptyBody}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3.5">
          <div
            className="relative size-[164px] shrink-0"
            onMouseLeave={() => setHoveredKey(null)}
          >
            <PieChart width={164} height={164} accessibilityLayer={false}>
              <Pie
                data={nonZero}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={70}
                startAngle={90}
                endAngle={-270}
                paddingAngle={nonZero.length > 1 ? 2 : 0}
                isAnimationActive={false}
                shape={renderShape}
                onMouseEnter={(_, index) => {
                  const hit = nonZero[index];
                  if (hit) setHoveredKey(hit.key);
                }}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={(_, index) => {
                  const hit = nonZero[index];
                  if (hit) toggleSelect(hit.key, hit.value);
                }}
              >
                {nonZero.map((seg) => (
                  <Cell key={seg.key} fill={seg.color} />
                ))}
              </Pie>
            </PieChart>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
              <span className="text-2xl font-bold leading-none tabular-nums text-ink">
                {(activeSeg ? activeSeg.value : total).toLocaleString()}
              </span>
              <span className="mt-1 max-w-[90px] truncate text-xs font-medium text-ink-muted">
                {activeSeg ? `${activeShare}%` : totalLabel}
              </span>
              {activeSeg && (
                <span className="max-w-[90px] truncate text-xs text-ink-subtle">
                  {activeSeg.label}
                </span>
              )}
            </div>
          </div>

          <ul className="w-full min-w-0 space-y-1" role="list">
            {segments.map((seg) => {
              const share =
                total > 0 ? Math.round((seg.value / total) * 100) : 0;
              const isSelected = selectedKey === seg.key;
              const isHovered = hoveredKey === seg.key;
              const disabled = seg.value <= 0;
              return (
                <li key={seg.key}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={isSelected}
                    onMouseEnter={() => !disabled && setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => toggleSelect(seg.key, seg.value)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-all duration-150 motion-reduce:transition-none",
                      disabled
                        ? "cursor-default opacity-50"
                        : isSelected
                          ? "bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-200"
                          : isHovered
                            ? "bg-slate-100 text-ink"
                            : "text-ink hover:bg-slate-100/80",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2.5 shrink-0 rounded-full transition-transform duration-150",
                          (isHovered || isSelected) && "scale-125",
                        )}
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate font-medium">{seg.label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                      <span className="font-semibold text-ink">
                        {seg.value.toLocaleString()}
                      </span>
                      <span className="text-ink-subtle">({share}%)</span>
                      {!disabled && (
                        <ChevronRight
                          size={13}
                          aria-hidden="true"
                          className={cn(
                            "text-ink-subtle transition-transform duration-150",
                            (isHovered || isSelected) &&
                              "translate-x-0.5 text-brand-700",
                          )}
                        />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Smooth interactive drill-down drawer when user clicks a slice */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none",
          selectedSeg
            ? "mt-3 grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          {selectedSeg && (
            <div className="rounded-xl border border-brand-100 bg-brand-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: selectedSeg.color }}
                  />
                  <p className="truncate text-xs font-semibold text-ink">
                    {selectedSeg.label} — {selectedSeg.value.toLocaleString()} (
                    {total > 0
                      ? Math.round((selectedSeg.value / total) * 100)
                      : 0}
                    %)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="grid size-6 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-white hover:text-ink"
                  aria-label={closeLabel ?? "Close detail"}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
              {selectedSeg.hint && (
                <p className="mt-1 text-xs text-ink-muted">
                  {selectedSeg.hint}
                </p>
              )}
              {selectedSeg.detailItems &&
                selectedSeg.detailItems.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {selectedSeg.detailItems.map((item) => {
                      const inner = (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-ink">
                              {item.label}
                            </p>
                            {item.sublabel && (
                              <p className="truncate text-xs text-ink-subtle">
                                {item.sublabel}
                              </p>
                            )}
                          </div>
                          {item.value !== undefined && (
                            <span
                              className={cn(
                                "shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums",
                                ITEM_TONE[item.tone ?? "neutral"],
                              )}
                            >
                              {item.value}
                            </span>
                          )}
                        </>
                      );
                      if (item.to) {
                        return (
                          <li key={item.id}>
                            <Link
                              to={item.to}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white/90 px-2.5 py-2 transition-colors hover:bg-white"
                            >
                              {inner}
                            </Link>
                          </li>
                        );
                      }
                      if (item.onClick) {
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={item.onClick}
                              className="flex w-full items-center justify-between gap-2 rounded-lg bg-white/90 px-2.5 py-2 text-left transition-colors hover:bg-white"
                            >
                              {inner}
                            </button>
                          </li>
                        );
                      }
                      return (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white/90 px-2.5 py-2"
                        >
                          {inner}
                        </li>
                      );
                    })}
                  </ul>
                )}
              {(selectedSeg.actionTo || selectedSeg.onAction) &&
                selectedSeg.actionLabel && (
                  <div className="mt-2.5 flex justify-end">
                    {selectedSeg.actionTo ? (
                      <Link
                        to={selectedSeg.actionTo}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
                      >
                        {selectedSeg.actionLabel}
                        <ChevronRight size={13} aria-hidden="true" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={selectedSeg.onAction}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
                      >
                        {selectedSeg.actionLabel}
                        <ChevronRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
