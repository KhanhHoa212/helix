import { formatNumber } from "@/shared/i18n/formatting";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { SourceTag } from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
export type Tone = "brand" | "success" | "warning" | "danger" | "neutral";
export const palette = {
  brand: "#1392ec",
  brandSoft: "#93c5fd",
  success: "#237a47",
  warning: "#e0952a",
  danger: "#f3703f",
  neutral: "#9db0bd",
  grid: "#e8eff4",
  axis: "#708695",
};
const toneStyle: Record<
  Tone,
  {
    chip: string;
    bar: string;
    text: string;
    ring: string;
  }
> = {
  brand: {
    chip: "bg-brand-50 text-brand-700",
    bar: "bg-brand-600",
    text: "text-brand-700",
    ring: "#1392ec",
  },
  success: {
    chip: "bg-[#e5f4ea] text-[#237a47]",
    bar: "bg-[#237a47]",
    text: "text-[#237a47]",
    ring: "#237a47",
  },
  warning: {
    chip: "bg-[#fdf1dc] text-[#a76508]",
    bar: "bg-[#e0952a]",
    text: "text-[#a76508]",
    ring: "#e0952a",
  },
  danger: {
    chip: "bg-[#fde9e0] text-[#c2481c]",
    bar: "bg-[#f3703f]",
    text: "text-[#c2481c]",
    ring: "#f3703f",
  },
  neutral: {
    chip: "bg-surface-muted text-ink-muted",
    bar: "bg-[#9db0bd]",
    text: "text-ink-muted",
    ring: "#9db0bd",
  },
};
/** Bounded rounded panel with icon, source tag and description. */
export function Panel({
  icon: Icon,
  title,
  description,
  demo,
  action,
  children,
  className = "",
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  demo: boolean;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={`min-w-0 rounded-[22px] border border-line/70 bg-white p-5 shadow-[0_6px_24px_rgb(6,43,74,0.04)] ${className}`}
    >
      <header className="mb-5 flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Icon size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-bold tracking-tight text-brand-950">
                {title}
              </h3>
              <SourceTag live={!demo} demo={demo} />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
              {description}
            </p>
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
/** Tiny trend line drawn as inline SVG; null values break the line. */
export function Sparkline({
  values,
  color = palette.brand,
}: {
  values: Array<number | null>;
  color?: string;
}) {
  const points = values
    .map((value, index) => ({ value, index }))
    .filter(
      (
        p,
      ): p is {
        value: number;
        index: number;
      } => p.value !== null,
    );
  if (points.length < 2) return null;
  const max = Math.max(...points.map((p) => p.value));
  const min = Math.min(...points.map((p) => p.value));
  const range = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 26 - ((v - min) / range) * 22;
  const line = points.map((p) => `${x(p.index)},${y(p.value)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      className="h-9 w-full"
      aria-hidden="true"
    >
      <polygon
        points={`${x(first.index)},30 ${line} ${x(last.index)},30`}
        fill={color}
        opacity="0.1"
      />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={x(last.index)}
        cy={y(last.value)}
        r="2.4"
        fill={color}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
/** Headline metric tile with icon, optional progress bar or sparkline. */
export function KpiTile({
  icon: Icon,
  label,
  value,
  caption,
  tone = "brand",
  progress,
  trend,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  caption: ReactNode;
  tone?: Tone;
  progress?: number | null;
  trend?: Array<number | null>;
}) {
  const style = toneStyle[tone];
  return (
    <section
      aria-label={label}
      className="group relative overflow-hidden rounded-[22px] border border-line/70 bg-white p-5 shadow-[0_6px_24px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgb(6,43,74,0.08)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-[3px] ${style.bar} opacity-80`}
      />
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xs font-semibold text-ink-muted">{label}</h3>
        <span
          className={`grid h-8 w-8 place-items-center rounded-xl ${style.chip}`}
        >
          <Icon size={16} aria-hidden="true" />
        </span>
      </div>
      <strong className="mt-3 block text-[30px] font-bold leading-none tracking-tight tabular-nums text-brand-950">
        {typeof value === "number" ? formatNumber(value) : value}
      </strong>
      <p className="mt-2 text-xs leading-relaxed text-ink-subtle">{caption}</p>
      {progress !== undefined && progress !== null && (
        <ProgressBar value={progress} tone={tone} className="mt-3" />
      )}
      {trend && (
        <div className="mt-3">
          <Sparkline values={trend} color={style.ring} />
        </div>
      )}
    </section>
  );
}
export function ProgressBar({
  value,
  tone = "brand",
  className = "",
  label,
}: {
  value: number | null;
  tone?: Tone;
  className?: string;
  label?: string;
}) {
  const width = Math.max(0, Math.min(value ?? 0, 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : width}
      className={`h-2 overflow-hidden rounded-full bg-brand-50 ${className}`}
    >
      <div
        className={`h-full rounded-full ${toneStyle[tone].bar} transition-[width] duration-500 motion-reduce:transition-none`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}
export function Pill({
  tone = "neutral",
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${toneStyle[tone].chip}`}
    >
      {children}
    </span>
  );
}
export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-50 to-[#d8e8f5] text-[11px] font-bold text-brand-700"
    >
      {initials}
    </span>
  );
}
/** Donut ring with a centered total. Segments with zero value are skipped. */
export function Donut({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: Array<{
    label: string;
    value: number;
    color: string;
  }>;
  centerLabel: string;
  centerValue: ReactNode;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full -rotate-90"
        role="img"
        aria-label={segments
          .map((s) => `${s.label} ${formatNumber(s.value)}`)
          .join(", ")}
      >
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#eef3f7"
          strokeWidth="11"
        />
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => {
              const length = (s.value / total) * circumference;
              const gap =
                segments.filter((x) => x.value > 0).length > 1 ? 2 : 0;
              const node = (
                <circle
                  key={s.label}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="11"
                  strokeLinecap="butt"
                  strokeDasharray={`${Math.max(length - gap, 0)} ${circumference}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += length;
              return node;
            })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <strong className="text-2xl font-bold tabular-nums text-brand-950">
          {typeof centerValue === "number"
            ? formatNumber(centerValue)
            : centerValue}
        </strong>
        <span className="text-[11px] text-ink-subtle">{centerLabel}</span>
      </div>
    </div>
  );
}
/** Lightweight tooltip card for recharts custom content. */
export function ChartTip({
  title,
  rows,
}: {
  title: string;
  rows: Array<{
    label: string;
    value: ReactNode;
    color?: string;
  }>;
}) {
  return (
    <div className="min-w-[160px] rounded-xl border border-line bg-white p-3 text-xs shadow-lg">
      <strong className="text-brand-950">{title}</strong>
      <dl className="mt-2 space-y-1">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-4"
          >
            <dt className="flex items-center gap-1.5 text-ink-muted">
              {row.color && (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: row.color }}
                />
              )}
              {row.label}
            </dt>
            <dd className="font-semibold tabular-nums text-brand-950">
              {typeof row.value === "number"
                ? formatNumber(row.value)
                : row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
export const tableClass =
  "w-full text-left text-xs [&_th]:pb-3 [&_th]:text-[11px] [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-ink-subtle [&_td]:py-3.5 [&_td]:align-middle [&_td]:tabular-nums [&_tbody_tr]:border-t [&_tbody_tr]:border-line/60 [&_tbody_tr]:transition-colors hover:[&_tbody_tr]:bg-brand-50/40";
