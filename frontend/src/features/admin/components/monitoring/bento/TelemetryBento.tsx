import {
  useEffect,
  useId,
  type CSSProperties,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Activity, RefreshCw, X, type LucideIcon } from "lucide-react";
import type { MonitoringStatus } from "@/features/admin/api/systemMonitoringApi";
import { Skeleton } from "@/features/admin/components/monitoring/monitoringUi";
import { cn } from "@/shared/utils";

/**
 * The monitoring "telemetry bento": one health block (segmented arc gauge, three small counts, a facts list), one
 * two-line daily chart with a crosshair, one ruler table and one donut that filters it. Admin and every role page are
 * built from these pieces so they read alike.
 */

export const bentoCard =
  "min-w-0 rounded-2xl border border-line bg-white transition-[border-color] duration-200 hover:border-slate-300/80 motion-reduce:transition-none";

export const insetPanel = "rounded-xl border border-line bg-slate-50";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

/** Status colours of the bento; CSS tokens adapt cleanly between daylight and dim themes. */
export const TONE: Record<
  MonitoringStatus,
  { fg: string; bg: string; dot: string; fill: string }
> = {
  Healthy: {
    fg: "var(--tone-healthy-fg)",
    bg: "var(--tone-healthy-bg)",
    dot: "var(--tone-healthy-dot)",
    fill: "var(--tone-healthy-fill)",
  },
  Warning: {
    fg: "var(--tone-warning-fg)",
    bg: "var(--tone-warning-bg)",
    dot: "var(--tone-warning-dot)",
    fill: "var(--tone-warning-fill)",
  },
  Critical: {
    fg: "var(--tone-critical-fg)",
    bg: "var(--tone-critical-bg)",
    dot: "var(--tone-critical-dot)",
    fill: "var(--tone-critical-fill)",
  },
  Off: {
    fg: "var(--tone-off-fg)",
    bg: "var(--tone-off-bg)",
    dot: "var(--tone-off-dot)",
    fill: "var(--tone-off-fill)",
  },
  Unknown: {
    fg: "var(--tone-off-fg)",
    bg: "var(--tone-off-bg)",
    dot: "var(--tone-unknown-dot)",
    fill: "var(--tone-unknown-dot)",
  },
};

/** Brand shades for parts of one whole (donut, legend), adapting to active theme accent. */
export const PART_COLORS = [
  "var(--blue-500)",
  "color-mix(in srgb, var(--blue-500) 64%, transparent)",
  "color-mix(in srgb, var(--blue-500) 40%, transparent)",
  "color-mix(in srgb, var(--blue-500) 22%, transparent)",
  "#94a3b8",
];

const SERIES_A = "var(--blue-500)";
const SERIES_B = "#10b981";

/** Keyframes and hover rules the pieces share; render once per page. */
export function BentoStyles() {
  return (
    <style>{`
      @media (prefers-reduced-motion:no-preference){
        .bento-pulse{animation:bento-pulse 2.6s ease-in-out infinite}
        .bento-tick{animation:bento-tick .6s cubic-bezier(.2,.8,.3,1) both;animation-delay:calc(var(--i) * 26ms)}
        .bento-rise{animation:bento-rise .46s cubic-bezier(.22,1,.36,1) both;animation-delay:calc(var(--i) * 55ms)}
        .bento-panel-enter{animation:bento-panel-enter .24s cubic-bezier(.22,1,.36,1) both}
        .bento-glide{transition:transform .16s cubic-bezier(.22,1,.36,1)}
        .bento-seg{transition:transform .15s ease}
        .bento-tick-line{transition:stroke-width .14s ease}
      }
      @keyframes bento-pulse{0%,100%{transform:scale(1);opacity:.75}50%{transform:scale(1.85);opacity:0}}
      @keyframes bento-tick{from{stroke:var(--track-muted)}}
      @keyframes bento-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
      @keyframes bento-panel-enter{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
      .bento-tick-line:hover{stroke-width:10.5}
      .bento-row:hover .bento-row-icon,.bento-row[data-lit="true"] .bento-row-icon{border-color:var(--blue-600);background:var(--blue-50);color:var(--blue-600)}
      .bento-row:hover .bento-seg{transform:scaleY(1.22)}
      .bento-row:hover .bento-row-action{border-color:var(--blue-600);background:var(--blue-600);color:#fff}
    `}</style>
  );
}

export function StatusPill({
  status,
  label,
  pulse,
  size = "md",
  className,
}: {
  status: MonitoringStatus;
  label: string;
  pulse?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const tone = TONE[status];
  const alertPill =
    size === "sm" && (status === "Warning" || status === "Critical");
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5",
        size === "md"
          ? "text-xs font-medium"
          : alertPill
            ? "rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-black/5"
            : "text-xs font-medium",
        className,
      )}
      style={
        alertPill
          ? { background: tone.bg, color: tone.fg }
          : {
              color:
                status === "Warning" || status === "Critical"
                  ? tone.fg
                  : "var(--ink-2)",
            }
      }
    >
      <span
        className={cn(
          "relative flex shrink-0",
          size === "md" ? "size-2" : "size-1.5",
        )}
      >
        {pulse && (
          <span
            aria-hidden="true"
            className="bento-pulse absolute inset-0 rounded-full"
            style={{ background: tone.dot }}
          />
        )}
        <span
          aria-hidden="true"
          className="relative size-full rounded-full"
          style={{ background: tone.dot }}
        />
      </span>
      <span className="truncate">{label}</span>
    </span>
  );
}

/** Page header: eyebrow status and title on the left, page controls on the right. */
export function BentoHeader({
  pill,
  title,
  subtitle,
  action,
  children,
}: {
  pill: ReactNode;
  title: string;
  subtitle?: string;
  /** Primary compact action shown beside the title on mobile and at the end of controls on desktop. */
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 pt-1 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">{pill}</div>
            <h1 className="m-0 text-xl font-bold tracking-tight text-ink sm:text-[22px]">
              {title}
            </h1>
          </div>
          {action && <div className="shrink-0 lg:hidden">{action}</div>}
        </div>
        {subtitle && (
          <p className="m-0 max-w-[46rem] text-pretty text-sm text-ink-muted">
            {subtitle}
          </p>
        )}
      </div>
      {(children || action) && (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 lg:w-auto lg:shrink-0 lg:justify-end xl:flex-nowrap">
          {children}
          {action && <div className="hidden shrink-0 lg:block">{action}</div>}
        </div>
      )}
    </header>
  );
}

export function RefreshButton({
  label,
  busy,
  onClick,
}: {
  label: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-brand-600 bg-brand-600 px-3 text-xs font-semibold text-white transition-[background-color,transform] duration-150 hover:-translate-y-px hover:bg-brand-700 active:scale-[0.98] disabled:cursor-progress disabled:opacity-75 motion-reduce:transition-none sm:px-3.5",
        focusRing,
      )}
    >
      <RefreshCw
        size={14}
        aria-hidden="true"
        className={cn(busy && "animate-spin motion-reduce:animate-none")}
      />
      <span>{label}</span>
    </button>
  );
}

/** Small switch of views (page sections, chart flows); arrow keys move along it. */
export function BentoSwitch<T extends string>({
  value,
  options,
  onChange,
  label,
  role = "tablist",
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  role?: "tablist" | "radiogroup";
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const mountedRef = useRef(false);

  // Keep the selected tab comfortably visible inside horizontal scrollers on narrow screens without scrolling the page.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const activeIndex = options.findIndex((option) => option.value === value);
    const activeBtn = activeIndex >= 0 ? refs.current[activeIndex] : null;
    if (
      !scroller ||
      !activeBtn ||
      scroller.scrollWidth <= scroller.clientWidth + 1
    ) {
      mountedRef.current = true;
      return;
    }
    const targetLeft =
      activeBtn.offsetLeft - (scroller.clientWidth - activeBtn.offsetWidth) / 2;
    scroller.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: mountedRef.current ? "smooth" : "auto",
    });
    mountedRef.current = true;
  }, [value, options]);

  const move = (event: KeyboardEvent, index: number) => {
    const step =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div
      ref={scrollerRef}
      role={role}
      aria-label={label}
      className="inline-flex max-w-full overflow-x-auto rounded-xl border border-line bg-white p-0.5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role={role === "tablist" ? "tab" : "radio"}
            aria-selected={role === "tablist" ? selected : undefined}
            aria-checked={role === "radiogroup" ? selected : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, index)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 font-medium transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none sm:py-1",
              focusRing,
              selected
                ? "bg-[var(--blue-50)] font-semibold text-[var(--blue-900)] shadow-xs"
                : "text-ink-muted hover:bg-slate-50 hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Pressed-state tabs inside a card (table filters). */
export function FilterTabs<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none",
              focusRing,
              selected
                ? "bg-white text-ink shadow-xs"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function FilterChip({
  label,
  clearLabel,
  onClear,
}: {
  label: string;
  clearLabel: string;
  onClear: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={clearLabel}
      className={cn(
        "inline-flex max-w-[16rem] items-center gap-1 rounded-full bg-[var(--blue-50)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--blue-900)] transition-colors hover:bg-[var(--blue-100)]",
        focusRing,
      )}
    >
      <span className="truncate">{label}</span>
      <X size={12} aria-hidden="true" className="shrink-0" />
    </button>
  );
}

function gaugeColor(value: number) {
  if (value >= 85) return "#10b981";
  if (value >= 60) return SERIES_A;
  return "#d97706";
}

/**
 * Half-circle of 21 ticks. Lit ticks fill in once when the page opens (not on refresh) and turn green from 85%,
 * brand blue from 60%, amber below.
 */
export function ArcGauge({
  value,
  caption,
  label,
}: {
  value: number | null;
  caption: string;
  label: string;
}) {
  const total = 21;
  const lit = value === null ? 0 : Math.round((value / 100) * total);
  const color = value === null ? "var(--track-muted)" : gaugeColor(value);
  const cx = 130;
  const cy = 122;
  return (
    <div className="relative mx-auto w-full max-w-[260px] select-none">
      <svg
        viewBox="0 0 260 154"
        className="w-full overflow-visible"
        role="img"
        aria-label={label}
      >
        {Array.from({ length: total }, (_, i) => {
          const rad = ((-180 + (i / (total - 1)) * 180) * Math.PI) / 180;
          const on = i < lit;
          return (
            <line
              key={i}
              x1={cx + Math.cos(rad) * 75}
              y1={cy + Math.sin(rad) * 75}
              x2={cx + Math.cos(rad) * 102}
              y2={cy + Math.sin(rad) * 102}
              stroke={on ? color : "var(--track-muted)"}
              strokeWidth={7.5}
              strokeLinecap="round"
              className={cn("bento-tick-line", on && "bento-tick")}
              style={on ? ({ "--i": i } as CSSProperties) : undefined}
            />
          );
        })}
        <text
          x={cx}
          y={104}
          textAnchor="middle"
          fontSize={32}
          fontWeight={700}
          fill="var(--ink)"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {value === null ? "—" : `${value}%`}
        </text>
        <text
          x={cx}
          y={126}
          textAnchor="middle"
          fontSize={11}
          fontWeight={500}
          fill="var(--ink-3)"
        >
          {caption}
        </text>
        <text x={24} y={146} fontSize={11} fill="var(--ink-3)">
          0
        </text>
        <text
          x={236}
          y={146}
          textAnchor="end"
          fontSize={11}
          fill="var(--ink-3)"
        >
          100
        </text>
      </svg>
    </div>
  );
}

/** Small count: static, a filter (onClick) or a way to the page that lists what it counts (to). */
export function MiniKpi({
  icon: Icon,
  iconColor,
  value,
  label,
  active,
  onClick,
  to,
  title,
}: {
  icon: LucideIcon;
  iconColor?: string;
  value: string | null;
  label: string;
  active?: boolean;
  onClick?: () => void;
  to?: string;
  title?: string;
}) {
  const body = (
    <>
      <span className="flex items-center justify-center gap-1.5 text-base font-bold tabular-nums text-ink">
        <Icon
          size={14}
          aria-hidden="true"
          className="shrink-0"
          style={{ color: iconColor ?? SERIES_A }}
        />
        {value === null ? (
          <Skeleton className="h-4 w-8" />
        ) : (
          <span>{value}</span>
        )}
      </span>
      <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
        {label}
      </span>
    </>
  );
  const cls = cn(
    insetPanel,
    "min-w-0 px-2.5 py-2 text-center",
    active && "border-brand-600 bg-[var(--blue-50)]",
  );
  const live = cn(
    cls,
    "transition-[border-color,background-color,transform] duration-150 hover:-translate-y-px hover:border-brand-600 hover:bg-[var(--blue-50)] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
    focusRing,
  );
  if (to)
    return (
      <Link to={to} title={title} className={cn(live, "block")}>
        {body}
      </Link>
    );
  if (!onClick) return <div className={cls}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={live}
    >
      {body}
    </button>
  );
}

/** Facts list; a fact with `to` opens the page behind it (the whole row is the link). */
export function SpecList({
  items,
}: {
  items: { label: string; value: ReactNode; to?: string }[];
}) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-0.5 border-t border-line pt-3 text-xs sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            "-mx-2 flex min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-1.5",
            item.to &&
              "group relative transition-colors duration-150 hover:bg-slate-100 motion-reduce:transition-none",
          )}
        >
          <dt className="truncate text-ink-muted">{item.label}</dt>
          <dd className="m-0 truncate text-right font-semibold text-ink">
            {item.to ? (
              <Link
                to={item.to}
                className={cn(
                  "rounded-sm text-brand-700 after:absolute after:inset-0 after:rounded-lg group-hover:underline",
                  focusRing,
                )}
              >
                {item.value}
              </Link>
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Card title row used by every bento block. */
export function CardTitle({
  title,
  description,
  aside,
}: {
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="m-0 text-sm font-semibold text-ink">{title}</h2>
        {description && (
          <p className="m-0 mt-0.5 text-pretty text-xs text-ink-muted">
            {description}
          </p>
        )}
      </div>
      {aside}
    </div>
  );
}

/** Vietnam calendar day "2026-11-21" as "21/11", and with its weekday for the chart card. */
export function dayLabels(day: string, language: string) {
  const [year, month, date] = day.split("-").map(Number);
  const short = `${String(date).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
  const weekday = new Intl.DateTimeFormat(
    language.startsWith("vi") ? "vi-VN" : "en-GB",
    {
      weekday: "long",
      timeZone: "UTC",
    },
  ).format(new Date(Date.UTC(year, month - 1, date)));
  return {
    short,
    full: `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${short}`,
  };
}

function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

function useWidth<T extends HTMLElement>(initial: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(260, Math.round(entry.contentRect.width))),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface TelemetrySeries {
  label: string;
  values: number[];
}

/**
 * Two daily counts on one zero-based axis: A solid with a light area, B dashed. A crosshair follows the pointer (or
 * the arrow keys) and a card states both values of that day, plus one comparison when the caller gives it.
 */
export function TelemetryChart({
  labels,
  fullLabels,
  a,
  b,
  compare,
  ariaLabel,
  defaultIndex,
  formatNumber,
}: {
  labels: string[];
  fullLabels: string[];
  a: TelemetrySeries;
  b: TelemetrySeries;
  compare?: (a: number, b: number) => { label: string; value: string } | null;
  ariaLabel: string;
  defaultIndex?: number;
  formatNumber: (value: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(600);
  const [hover, setHover] = useState<number | null>(null);
  const liveId = useId();
  const count = labels.length;
  if (count === 0) {
    return (
      <div
        ref={ref}
        className="grid h-[212px] w-full place-items-center rounded-lg border border-dashed border-line text-xs text-ink-muted"
      >
        —
      </div>
    );
  }
  const last = count - 1;
  const index = Math.min(Math.max(hover ?? defaultIndex ?? last, 0), last);

  const h = 212;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const peak = Math.max(0, ...a.values, ...b.values);
  const step = niceStep(Math.max(peak, 3) / 3);
  const top = step * Math.max(1, Math.ceil(peak / step));
  const plotW = width - padL - padR;
  const x = (i: number) =>
    padL + (count <= 1 ? plotW / 2 : (i / (count - 1)) * plotW);
  const y = (v: number) => padT + (1 - v / top) * (h - padT - padB);
  const path = (values: number[]) =>
    values
      .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(" ");
  const area = `${path(a.values)} L${x(last).toFixed(1)} ${h - padB} L${x(0).toFixed(1)} ${h - padB} Z`;
  const ticks = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, i) => i * step,
  );
  const labelEvery = Math.max(
    1,
    Math.ceil(44 / Math.max(1, plotW / Math.max(1, last))),
  );

  const av = a.values[index] ?? 0;
  const bv = b.values[index] ?? 0;
  const extra = compare?.(av, bv) ?? null;
  const headerText = fullLabels[index] ?? labels[index] ?? "";
  const aNum = formatNumber(av);
  const bNum = formatNumber(bv);
  const longestRowChars = Math.max(
    headerText.length,
    a.label.length + aNum.length + 4,
    b.label.length + bNum.length + 4,
    extra ? extra.label.length + extra.value.length + 3 : 0,
  );
  const cardW = Math.min(
    Math.max(176, Math.min(248, Math.ceil(longestRowChars * 6.4 + 34))),
    Math.max(164, width - 8),
  );
  const cardH = extra ? 80 : 62;
  const cx = x(index);
  const rawCardX = cx + 14 + cardW > width - 4 ? cx - 14 - cardW : cx + 14;
  const cardX = Math.max(4, Math.min(rawCardX, width - cardW - 4));
  const cardY = Math.max(6, Math.min(y(av) - cardH / 2, h - padB - cardH - 4));
  const slot = count > 1 ? plotW / (count - 1) : plotW;
  // Regular day labels at a readable spacing, the last day always (anchored at the end), and none crowding the
  // highlighted day, which is always labelled.
  const regular = new Set<number>();
  for (let i = 0; i <= last; i += labelEvery) regular.add(i);
  if (!regular.has(last)) {
    const previous = last - (last % labelEvery);
    if ((last - previous) * slot < 52) regular.delete(previous);
    regular.add(last);
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    setHover(Math.min(Math.max(index + delta, 0), last));
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-describedby={liveId}
      className={cn("relative w-full rounded-lg", focusRing)}
    >
      <svg
        width={width}
        height={h}
        viewBox={`0 0 ${width} ${h}`}
        className="block overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        {ticks.map((value) => (
          <g key={value}>
            <line
              x1={padL}
              x2={width - padR}
              y1={y(value)}
              y2={y(value)}
              stroke="var(--line)"
              strokeWidth={1}
            />
            <text
              x={padL - 8}
              y={y(value) + 3.5}
              textAnchor="end"
              fontSize={10.5}
              fill="var(--ink-3)"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {formatNumber(value)}
            </text>
          </g>
        ))}
        <path d={area} fill={SERIES_A} fillOpacity={0.08} />
        <path
          d={path(b.values)}
          fill="none"
          stroke={SERIES_B}
          strokeWidth={1.8}
          strokeDasharray="4 4"
          strokeLinejoin="round"
        />
        <path
          d={path(a.values)}
          fill="none"
          stroke={SERIES_A}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <g className="bento-glide" style={{ transform: `translateX(${cx}px)` }}>
          <line
            x1={0}
            x2={0}
            y1={padT}
            y2={h - padB}
            stroke="var(--ink-3)"
            strokeWidth={1}
            strokeDasharray="3 3"
            strokeOpacity={0.6}
          />
          <circle
            cx={0}
            cy={y(bv)}
            r={3.5}
            fill={SERIES_B}
            stroke="var(--surface)"
            strokeWidth={1.5}
          />
          <circle
            cx={0}
            cy={y(av)}
            r={5}
            fill={SERIES_A}
            stroke="var(--surface)"
            strokeWidth={2}
          />
        </g>

        <g
          className="bento-glide pointer-events-none"
          style={{ transform: `translate(${cardX}px, ${cardY}px)` }}
          aria-hidden="true"
        >
          <rect
            width={cardW}
            height={cardH}
            rx={10}
            fill="var(--surface)"
            stroke="var(--line)"
            style={{ filter: "drop-shadow(0 8px 18px rgba(4,10,20,0.22))" }}
          />
          <text x={11} y={18} fontSize={11} fontWeight={600} fill="var(--ink)">
            {fullLabels[index]}
          </text>
          <line x1={11} x2={cardW - 11} y1={25} y2={25} stroke="var(--line)" />
          <circle cx={15} cy={38} r={3} fill={SERIES_A} />
          <text x={23} y={41.5} fontSize={10.5} fill="var(--ink-2)">
            {a.label}
          </text>
          <text
            x={cardW - 11}
            y={41.5}
            textAnchor="end"
            fontSize={10.5}
            fontWeight={600}
            fill="var(--ink)"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {formatNumber(av)}
          </text>
          <circle cx={15} cy={54} r={3} fill={SERIES_B} />
          <text x={23} y={57.5} fontSize={10.5} fill="var(--ink-2)">
            {b.label}
          </text>
          <text
            x={cardW - 11}
            y={57.5}
            textAnchor="end"
            fontSize={10.5}
            fontWeight={600}
            fill="var(--ink)"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {formatNumber(bv)}
          </text>
          {extra && (
            <>
              <text x={11} y={72.5} fontSize={10} fill="var(--ink-3)">
                {extra.label}
              </text>
              <text
                x={cardW - 11}
                y={72.5}
                textAnchor="end"
                fontSize={10}
                fontWeight={600}
                fill={SERIES_A}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {extra.value}
              </text>
            </>
          )}
        </g>

        {labels.map((label, i) => {
          const edgePair =
            i === 0 || i === last || index === 0 || index === last;
          const minGap = edgePair ? 54 : 46;
          const shown =
            i === index ||
            (regular.has(i) && Math.abs(i - index) * slot >= minGap);
          return (
            <g key={label + i}>
              {shown && (
                <text
                  x={x(i)}
                  y={h - 8}
                  textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
                  fontSize={11}
                  fontWeight={i === index ? 600 : 400}
                  fill={i === index ? "var(--ink)" : "var(--ink-3)"}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {label}
                </text>
              )}
              <rect
                x={x(i) - slot / 2}
                y={0}
                width={slot}
                height={h}
                fill="transparent"
                className="cursor-crosshair"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
              />
            </g>
          );
        })}
      </svg>
      <p id={liveId} className="sr-only" aria-live="polite">
        {`${fullLabels[index]}: ${a.label} ${formatNumber(av)}, ${b.label} ${formatNumber(bv)}${extra ? `, ${extra.label} ${extra.value}` : ""}`}
      </p>
    </div>
  );
}

export function ChartLegend({ a, b }: { a: string; b: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-ink-muted">
      <span className="inline-flex items-center gap-1.5">
        <i
          aria-hidden="true"
          className="inline-block h-0.5 w-3 rounded"
          style={{ background: SERIES_A }}
        />
        {a}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <i
          aria-hidden="true"
          className="inline-block w-3 border-t-2 border-dashed"
          style={{ borderColor: SERIES_B }}
        />
        {b}
      </span>
    </div>
  );
}

export function Insight({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        insetPanel,
        "flex items-start gap-2.5 px-3.5 py-2.5 text-xs",
      )}
    >
      <Activity
        size={16}
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-brand-600"
      />
      <p className="m-0 text-pretty leading-5 text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong> {children}
      </p>
    </div>
  );
}

/** Ten small bars for a share. */
export function MicroMeter({
  value,
  status,
  title,
}: {
  value: number | null;
  status: MonitoringStatus;
  title: string;
}) {
  const lit = value === null ? 0 : Math.round(value / 10);
  // Keep bar colour consistent with row status so a warning/critical row never flashes emerald green.
  const fill =
    status === "Off" || status === "Unknown" || value === null
      ? TONE.Off.fill
      : status === "Critical"
        ? TONE.Critical.fill
        : status === "Warning"
          ? TONE.Warning.fill
          : gaugeColor(value);
  return (
    <span className="inline-flex items-center gap-2" title={title}>
      <span aria-hidden="true" className="inline-flex items-center gap-[2.5px]">
        {Array.from({ length: 10 }, (_, i) => (
          <span
            key={i}
            className="bento-seg block h-3.5 w-[3.5px] rounded-[1.5px]"
            style={{ background: i < lit ? fill : "var(--track-muted)" }}
          />
        ))}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "w-9 text-xs font-semibold tabular-nums",
          value === null ? "text-ink-subtle" : "text-ink",
        )}
      >
        {value === null ? "—" : `${value}%`}
      </span>
      <span className="sr-only">{title}</span>
    </span>
  );
}

export interface DonutPart {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** Donut whose parts and legend rows filter a table: hover previews, a click locks the filter. */
export function LinkedDonut({
  parts,
  selected,
  onSelect,
  onHover,
  centerLabel,
  emptyLabel,
  formatNumber,
  legendLabel,
}: {
  parts: DonutPart[];
  selected: string | null;
  onSelect: (key: string | null) => void;
  onHover?: (key: string | null) => void;
  centerLabel: string;
  emptyLabel: string;
  formatNumber: (value: number) => string;
  legendLabel: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const r = 52;
  const circ = 2 * Math.PI * r;
  const focus = hovered ?? selected;
  const focused = parts.find((part) => part.key === focus);
  const hover = (key: string | null) => {
    setHovered(key);
    onHover?.(key);
  };
  const visible = parts.filter((part) => part.value > 0);
  const starts = visible.map((_, index) =>
    visible
      .slice(0, index)
      .reduce((sum, part) => sum + (part.value / total) * circ, 0),
  );

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative grid size-[140px] shrink-0 place-items-center">
        <svg viewBox="0 0 140 140" className="size-[140px]" aria-hidden="true">
          <circle
            cx={70}
            cy={70}
            r={r}
            fill="none"
            stroke="var(--donut-track)"
            strokeWidth={15}
          />
          {visible.map((part, index) => {
            const ratio = part.value / total;
            const gap = visible.length > 1 ? 3 : 0;
            const length = Math.max(2, ratio * circ - gap);
            const start = starts[index];
            const isSelected = selected === part.key;
            const dim = Boolean(focus) && focus !== part.key;
            return (
              <circle
                key={part.key}
                cx={70}
                cy={70}
                r={r}
                fill="none"
                stroke={part.color}
                strokeWidth={isSelected || hovered === part.key ? 19 : 15}
                strokeDasharray={`${length.toFixed(2)} ${(circ - length).toFixed(2)}`}
                strokeDashoffset={(-start).toFixed(2)}
                transform="rotate(-90 70 70)"
                className="cursor-pointer transition-[opacity,stroke-width] duration-150 motion-reduce:transition-none"
                style={{ opacity: dim ? 0.28 : 1, pointerEvents: "stroke" }}
                onPointerEnter={() => hover(part.key)}
                onPointerLeave={() => hover(null)}
                onClick={() => onSelect(isSelected ? null : part.key)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <strong className="text-xl font-bold tabular-nums text-ink">
            {formatNumber(focused ? focused.value : total)}
          </strong>
          <span className="line-clamp-2 text-[11px] leading-tight text-ink-muted">
            {focused ? focused.label : total === 0 ? emptyLabel : centerLabel}
          </span>
        </div>
      </div>

      <ul
        aria-label={legendLabel}
        className="m-0 w-full min-w-0 flex-1 list-none divide-y divide-line p-0"
      >
        {parts.map((part) => {
          const isSelected = selected === part.key;
          const dim = Boolean(focus) && focus !== part.key;
          const share = total > 0 ? Math.round((part.value / total) * 100) : 0;
          return (
            <li key={part.key}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(isSelected ? null : part.key)}
                onPointerEnter={() => hover(part.key)}
                onPointerLeave={() => hover(null)}
                onFocus={() => hover(part.key)}
                onBlur={() => hover(null)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-[background-color,opacity,transform] duration-150 hover:translate-x-0.5 hover:bg-slate-50 motion-reduce:transition-none motion-reduce:hover:translate-x-0",
                  focusRing,
                  isSelected && "bg-[var(--blue-50)]",
                )}
                style={{ opacity: dim ? 0.45 : 1 }}
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: part.color }}
                />
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">
                  {part.label}
                </span>
                <span className="text-xs font-semibold tabular-nums text-ink">
                  {formatNumber(part.value)}
                </span>
                <span className="w-9 text-right text-xs tabular-nums text-ink-muted">
                  {share}%
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Placeholder of the bento while the first answer loads. */
export function BentoSkeleton() {
  return (
    <div aria-busy="true" className="grid min-w-0 gap-4 lg:grid-cols-12">
      <div
        className={cn(
          bentoCard,
          "flex h-[380px] flex-col justify-between p-5 lg:col-span-5",
        )}
      >
        <Skeleton className="h-3 w-32" />
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 rounded-xl" />
          ))}
        </div>
        <div className="mx-auto size-36 rounded-full border-[14px] border-slate-100" />
        <Skeleton className="h-3 w-full" />
      </div>
      <div
        className={cn(
          bentoCard,
          "flex h-[380px] flex-col justify-between p-5 lg:col-span-7",
        )}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-7 w-full rounded-lg" />
        ))}
      </div>
      <div
        className={cn(bentoCard, "flex h-72 flex-col gap-4 p-5 lg:col-span-7")}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-8 w-full rounded-lg" />
        ))}
      </div>
      <div
        className={cn(
          bentoCard,
          "flex h-72 items-center justify-center p-5 lg:col-span-5",
        )}
      >
        <div className="size-32 rounded-full border-[14px] border-slate-100" />
      </div>
    </div>
  );
}
