import type { CSSProperties, ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import Pagination from "@/components/common/Pagination";
import {
  BentoSkeleton,
  bentoCard,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import { WidgetState } from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import { getLocale, useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils";

/**
 * Pieces the live monitoring tabs (operations, learning, students) share so they read like the work tab: the same
 * cards, table rows, row actions and meters as the telemetry bento.
 */

export const BRAND = "#0d79c7";
export const GREEN = "#10b981";
export const AMBER = "#d97706";
export const SLATE = "#94a3b8";

export const tableBase = "w-full border-collapse text-left text-xs";
export const theadBase = "border-b border-line bg-slate-50/70 text-ink-muted";
export const thBase = "px-3 py-2.5 font-medium first:pl-4 last:pr-4";
export const tdBase = "px-3 py-3 align-middle first:pl-4 last:pr-4";
export const rowBase =
  "bento-row transition-colors duration-150 hover:bg-slate-50 motion-reduce:transition-none";
export const rowIcon =
  "bento-row-icon grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-[11px] font-semibold text-ink-muted transition-colors duration-150";
export const rowAction =
  "bento-row-action inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink transition-[background-color,border-color,color,transform] duration-150 hover:border-brand-600 hover:bg-brand-600 hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none sm:h-7";
export const subtleLink =
  "rounded-sm hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

/** Staggered rise of the bento cards, as on the work tab. */
export const rise = (index: number) => ({ "--i": index }) as CSSProperties;

export const number = (value: number) => formatNumber(value);

/** Whole percent for the gauge and meters (they print the value as is). */
export const whole = (value: number | null) =>
  value === null ? null : Math.round(value);

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

/** "14:21" in Vietnam time, for the card corner. */
export function UpdatedAt({ iso }: { iso: string | null | undefined }) {
  const { t } = useTranslation();
  if (!iso) return null;
  const time = new Intl.DateTimeFormat(getLocale(), {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return (
    <span className="text-[11px] font-medium tabular-nums text-ink-muted">
      {t("monitoring:updatedAt", { time })}
    </span>
  );
}

/** Loading shows the bento outline; a failed read says so and offers a retry (never sample numbers). */
export function LiveFallback({
  loading,
  retry,
}: {
  loading: boolean;
  retry: () => void;
}) {
  const { t } = useTranslation();
  if (loading)
    return (
      <div role="status" aria-label={t("monitoring:loadingLive")}>
        <BentoSkeleton />
      </div>
    );
  return (
    <div className={cn(bentoCard, "p-5")}>
      <WidgetState error retry={retry} />
    </div>
  );
}

/** Ten small bars for a share, in one colour: no threshold is implied for these rates. */
export function SegMeter({
  value,
  title,
  color = BRAND,
}: {
  value: number | null;
  title: string;
  color?: string;
}) {
  const shown = whole(value);
  const lit = shown === null ? 0 : Math.round(shown / 10);
  return (
    <span className="inline-flex items-center gap-2" title={title}>
      <span aria-hidden="true" className="inline-flex items-center gap-[2.5px]">
        {Array.from({ length: 10 }, (_, i) => (
          <span
            key={i}
            className="bento-seg block h-3.5 w-[3.5px] rounded-[1.5px]"
            style={{ background: i < lit ? color : "var(--track-muted)" }}
          />
        ))}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "w-10 text-xs font-semibold tabular-nums",
          shown === null ? "text-ink-subtle" : "text-ink",
        )}
      >
        {shown === null ? "—" : `${shown}%`}
      </span>
      <span className="sr-only">{title}</span>
    </span>
  );
}

/** A meter with the counts it was computed from underneath. */
export function MeterCell({
  value,
  title,
  detail,
  color,
}: {
  value: number | null;
  title: string;
  detail: ReactNode;
  color?: string;
}) {
  return (
    <div className="min-w-[118px]">
      <SegMeter value={value} title={title} color={color} />
      <p className="m-0 mt-0.5 whitespace-nowrap text-[11px] text-ink-subtle">
        {detail}
      </p>
    </div>
  );
}

/** Count figure: amber text when there is something to do, quiet muted at zero (no pill clutter). */
export function CountBadge({ value }: { value: number }) {
  return value > 0 ? (
    <span className="text-xs font-semibold tabular-nums text-amber-700">
      {number(value)}
    </span>
  ) : (
    <span className="text-xs tabular-nums text-ink-subtle">0</span>
  );
}

/** Table card of the bento: title, filter chip and tabs on top, rows, then paging. */
export function TableCard({
  title,
  chip,
  tabs,
  description,
  children,
  footer,
  className,
  style,
}: {
  title: ReactNode;
  chip?: ReactNode;
  tabs?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <section
      className={cn(bentoCard, "flex flex-col overflow-hidden", className)}
      style={style}
    >
      <div className="border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="m-0 text-sm font-semibold text-ink">{title}</h2>
            {chip}
          </div>
          {tabs}
        </div>
        {description && (
          <p className="m-0 mt-1 text-pretty text-[11px] leading-snug text-ink-muted">
            {description}
          </p>
        )}
      </div>
      <div className="min-w-0 flex-1 overflow-x-auto">{children}</div>
      {footer}
    </section>
  );
}

export function EmptyRow({
  colSpan,
  label,
}: {
  colSpan: number;
  label: string;
}) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className="px-4 py-10 text-center text-sm text-ink-muted"
      >
        {label}
      </td>
    </tr>
  );
}

/** Page and page size live in the address, so a link or refresh keeps the same rows. */
export function usePaging() {
  const [params, setParams] = useSearchParams();
  return (page: number, size: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(page));
    next.set("pageSize", String(size));
    setParams(next, { replace: true });
  };
}

export function CardPagination({
  page,
  onChange,
}: {
  page: {
    pageNumber: number;
    pageSize: number;
    totalPages: number;
    totalCount: number;
  };
  onChange: (page: number, size: number) => void;
}) {
  return (
    <Pagination
      page={page.pageNumber}
      pageSize={page.pageSize}
      totalPages={page.totalPages}
      totalCount={page.totalCount}
      onChange={(next) => onChange(next, page.pageSize)}
      onPageSizeChange={(size) => onChange(1, size)}
      className="rounded-none border-0 border-t border-line"
    />
  );
}

/** Collapsible table of the counts behind a chart. */
export function CountsDetails({
  summary,
  children,
}: {
  summary: string;
  children: ReactNode;
}) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-semibold text-brand-700 hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none"
        >
          ›
        </span>
        <span>{summary}</span>
      </summary>
      <div className="mt-2 max-w-full overflow-x-auto rounded-xl border border-line">
        {children}
      </div>
    </details>
  );
}

/** Link to a list page that keeps the program and course chosen on the monitoring page. */
export function useScopedLink() {
  const [params] = useSearchParams();
  return (path: string, extra: Record<string, string> = {}) => {
    const query = new URLSearchParams();
    for (const key of ["programId", "courseId"]) {
      const value = params.get(key);
      if (value) query.set(key, value);
    }
    for (const [key, value] of Object.entries(extra)) query.set(key, value);
    return query.size ? `${path}?${query}` : path;
  };
}
