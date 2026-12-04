import { useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Coins,
  Minus,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Pagination from "@/components/common/Pagination";
import { classAssistantApi } from "@/features/class-assistant/api/classAssistantApi";
import { classAssistantKeys } from "@/features/class-assistant/api/classAssistantKeys";
import type {
  ClassAssistantDailyPoint,
  ClassAssistantModelRow,
  ClassAssistantReport,
  ClassAssistantUserUsage,
} from "@/features/class-assistant/types";
import { useUrlListState } from "@/features/admin/hooks/useUrlListState";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { Panel, Segmented } from "./MonitoringBlocks";
import { Skeleton, formatAge } from "./monitoringUi";

const PERIODS = ["7", "30", "90", "365"] as const;
type Period = (typeof PERIODS)[number];
type ReportFilters = { days: Period };
const FILTER_PARSERS = {
  days: (raw: string | null): Period =>
    PERIODS.find((period) => period === raw) ?? "30",
};
const FILTER_DEFAULTS: ReportFilters = { days: "30" };

/** Same surface as every monitoring panel, so the tab reads as part of the page. */
const cardCls = "rounded-2xl border border-line bg-white";
const bentoCls = "";
const thCls =
  "px-3 py-2.5 text-xs font-medium text-ink-subtle first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";
const tdCls =
  "px-3 py-3 align-top first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";

const ERROR_LABEL_KEYS = {
  ASSISTANT_AI_TIMEOUT: "report.errors.labels.ASSISTANT_AI_TIMEOUT",
  ASSISTANT_AI_FAILED: "report.errors.labels.ASSISTANT_AI_FAILED",
  ASSISTANT_AI_INVALID_RESULT:
    "report.errors.labels.ASSISTANT_AI_INVALID_RESULT",
  ASSISTANT_NOT_CONFIGURED: "report.errors.labels.ASSISTANT_NOT_CONFIGURED",
} as const;
const ERROR_COLORS = ["#f59e0b", "#f3703f", "#b93632", "#8a5a00"];

type Better = "up" | "down" | null;
type SeriesKey = "conversations" | "records" | "turns";

interface ChartRow {
  date: string;
  label: string;
  conversations: number;
  programs: number;
  courses: number;
  classes: number;
  succeeded: number;
  failed: number;
}

/**
 * Monitoring tab for the academic assistant: activity by day, answer quality, models and people over a chosen period,
 * each headline compared with the previous period of the same length. Counts, timings and tokens only, never any
 * conversation content.
 */
export function AssistantReportTab() {
  const { t } = useTranslation("classAssistant");
  const list = useUrlListState(FILTER_PARSERS, FILTER_DEFAULTS);
  const days = Number(list.filters.days);
  const report = useQuery({
    queryKey: classAssistantKeys.report(days),
    queryFn: ({ signal }) => classAssistantApi.getReport(days, { signal }),
    placeholderData: keepPreviousData,
  });
  const data = report.data;

  return (
    <div className="grid min-w-0 gap-4">
      <ReportHeader
        report={data}
        pending={report.isPending}
        period={list.filters.days}
        onPeriod={(value) => list.setFilters({ days: value })}
      />

      {report.isError && !data ? (
        <LoadFailed
          title={t("report.loadError")}
          retrying={report.isFetching}
          onRetry={() => void report.refetch()}
          className={cn(cardCls, "px-4 py-4 sm:px-5")}
        />
      ) : (
        <div
          aria-busy={report.isFetching}
          className={cn(
            "grid min-w-0 gap-4 transition-opacity duration-200 motion-reduce:transition-none",
            report.isPlaceholderData && "opacity-60",
          )}
        >
          <div className="grid min-w-0 gap-4 lg:grid-cols-12">
            <ActivityCard report={data} className="lg:col-span-8" />
            <QualityCard report={data} className="lg:col-span-4" />
          </div>
          <ModelsCard report={data} />
        </div>
      )}

      {/* One failure notice is enough: the people list reads the same tables as the report. */}
      {!(report.isError && !data) && (
        <UsersCard
          days={days}
          pageNumber={list.pageNumber}
          pageSize={list.pageSize}
          onPageChange={list.setPageNumber}
          onPageSizeChange={list.setPageSize}
        />
      )}
    </div>
  );
}

function ReportHeader({
  report,
  pending,
  period,
  onPeriod,
}: {
  report: ClassAssistantReport | undefined;
  pending: boolean;
  period: Period;
  onPeriod: (value: Period) => void;
}) {
  const { t } = useTranslation("classAssistant");
  const hasMetrics = report?.metricsSince != null;
  const limited =
    report !== undefined &&
    (!hasMetrics ||
      new Date(report.metricsSince as string).getTime() >
        new Date(report.periodStart).getTime());

  return (
    <section
      className={cn(
        cardCls,
        "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5",
      )}
    >
      <div className="min-w-0 flex-1 basis-80">
        <h2 className="text-balance text-base font-semibold text-ink">
          {t("report.title")}
        </h2>
        <p className="mt-0.5 max-w-3xl text-pretty text-sm text-ink-muted">
          {t("report.description")}
        </p>
        {report ? (
          <p className="mt-2 text-pretty text-xs leading-relaxed text-ink-subtle">
            {t("report.periodCompare", {
              days: report.days,
              date: formatDate(report.periodStart),
            })}
            {limited ? (
              <>
                {" "}
                <span className="font-medium text-ink-muted">
                  {hasMetrics
                    ? t("report.metricsSince", {
                        date: formatDate(report.metricsSince),
                      })
                    : t("report.metricsNone")}
                </span>
              </>
            ) : null}
          </p>
        ) : pending ? (
          <Skeleton className="mt-2.5 h-3 w-64" />
        ) : null}
      </div>
      <Segmented
        value={period}
        onChange={onPeriod}
        label={t("report.periodLabel")}
        options={PERIODS.map((value) => ({
          value,
          label: t("report.periodOption", { days: value }),
        }))}
      />
    </section>
  );
}

/** A quiet, one-line notice with a retry, in place of numbers the server could not give. */
export function LoadFailed({
  title,
  retrying,
  onRetry,
  className,
}: {
  title: string;
  retrying?: boolean;
  onRetry: () => void;
  className?: string;
}) {
  const { t } = useTranslation("classAssistant");
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
          <AlertTriangle size={17} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-pretty text-xs text-ink-muted">
            {t("report.loadErrorHint")}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-[var(--blue-50)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60 motion-reduce:transition-none"
      >
        <RotateCcw
          size={14}
          aria-hidden="true"
          className={cn(retrying && "animate-spin motion-reduce:animate-none")}
        />
        {t("report.retry")}
      </button>
    </div>
  );
}

/** The change against the previous period as a small pill: green when that is the better direction, red when worse. */
function DeltaPill({
  current,
  previous,
  better,
  format,
}: {
  current: number | null;
  previous: number | null;
  better: Better;
  format: (value: number) => string;
}) {
  const { t } = useTranslation("classAssistant");
  if (current === null || previous === null)
    return (
      <span className="text-xs text-ink-subtle" title={t("report.deltaNone")}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("report.deltaNone")}</span>
      </span>
    );
  const diff = current - previous;
  const direction = diff === 0 ? "same" : diff > 0 ? "up" : "down";
  const improved =
    better === null || direction === "same" ? null : direction === better;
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
    <Pill
      tone={improved === null ? "neutral" : improved ? "good" : "bad"}
      title={label}
    >
      <Icon className="size-3" aria-hidden="true" />
      <span aria-hidden="true">{direction === "same" ? "0" : value}</span>
      <span className="sr-only">{label}</span>
    </Pill>
  );
}

const PILL_TONE = {
  good: "text-emerald-700",
  bad: "rounded-full bg-red-50 px-1.5 text-red-700 ring-1 ring-inset ring-black/5",
  warn: "rounded-full bg-amber-50 px-1.5 text-amber-800 ring-1 ring-inset ring-black/5",
  neutral: "text-ink-muted",
} as const;

function Pill({
  tone,
  title,
  children,
}: {
  tone: keyof typeof PILL_TONE;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-0.5 whitespace-nowrap text-[11px] font-semibold tabular-nums",
        PILL_TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

function useSeconds() {
  const { t } = useTranslation("classAssistant");
  return (value: number) =>
    t("stats.seconds", {
      value: formatNumber(value, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    });
}

const count = (value: number) => formatNumber(value);
const percent = (value: number) => formatPercent(value);

function toChartRows(daily: ClassAssistantDailyPoint[]): ChartRow[] {
  return daily.map((day) => ({
    date: day.date,
    label: formatDate(day.date, "DD/MM"),
    conversations: day.conversationsStarted,
    programs: day.programsCreated,
    courses: day.coursesCreated,
    classes: day.classesCreated,
    succeeded: Math.max(0, day.turns - day.failedTurns),
    failed: day.failedTurns,
  }));
}

/** Which bars each view stacks, bottom first. */
function useSeries() {
  const { t } = useTranslation("classAssistant");
  return {
    conversations: [
      {
        key: "conversations",
        label: t("report.trend.conversations"),
        color: "var(--blue-500)",
      },
    ],
    records: [
      {
        key: "programs",
        label: t("report.activity.programs"),
        color: "var(--blue-800)",
      },
      {
        key: "courses",
        label: t("report.activity.courses"),
        color: "var(--blue-500)",
      },
      {
        key: "classes",
        label: t("report.activity.classes"),
        color: "var(--blue-300)",
      },
    ],
    turns: [
      {
        key: "succeeded",
        label: t("report.activity.succeeded"),
        color: "#34b37a",
      },
      {
        key: "failed",
        label: t("report.activity.failedLabel"),
        color: "#f59e0b",
      },
    ],
  } satisfies Record<
    SeriesKey,
    { key: keyof ChartRow; label: string; color: string }[]
  >;
}

/** Three headline counts that double as the chart's view switch; the chart below shows the chosen one by day. */
function ActivityCard({
  report,
  className,
}: {
  report: ClassAssistantReport | undefined;
  className?: string;
}) {
  const { t } = useTranslation("classAssistant");
  const [view, setView] = useState<SeriesKey>("conversations");
  const series = useSeries()[view];
  const rows = useMemo(
    () => (report ? toChartRows(report.daily) : []),
    [report],
  );

  const records = (s: ClassAssistantReport["summary"]) =>
    s.programsCreated + s.coursesCreated + s.classesCreated;
  const turns = report?.daily.reduce((sum, day) => sum + day.turns, 0) ?? 0;
  const failed =
    report?.daily.reduce((sum, day) => sum + day.failedTurns, 0) ?? 0;

  const switches: {
    key: SeriesKey;
    label: string;
    value: number | null;
    badge: ReactNode;
  }[] = [
    {
      key: "conversations",
      label: t("report.activity.conversations"),
      value: report ? report.summary.conversations : null,
      badge: report && (
        <DeltaPill
          current={report.summary.conversations}
          previous={report.previous.conversations}
          better="up"
          format={count}
        />
      ),
    },
    {
      key: "records",
      label: t("report.activity.records"),
      value: report ? records(report.summary) : null,
      badge: report && (
        <DeltaPill
          current={records(report.summary)}
          previous={records(report.previous)}
          better="up"
          format={count}
        />
      ),
    },
    {
      key: "turns",
      label: t("report.activity.turns"),
      value: report ? turns : null,
      badge:
        report &&
        (failed > 0 ? (
          <Pill tone="warn">
            {t("report.activity.failed", { count: failed })}
          </Pill>
        ) : turns > 0 ? (
          <Pill tone="good">{t("report.activity.noFailed")}</Pill>
        ) : null),
    },
  ];

  const hasActivity = rows.some((row) =>
    series.some((s) => Number(row[s.key]) > 0),
  );

  return (
    <section
      className={cn(
        cardCls,
        "flex min-w-0 flex-col overflow-hidden",
        className,
      )}
    >
      <h2 className="sr-only">{t("report.trend.title")}</h2>
      <div
        role="group"
        aria-label={t("report.activity.label")}
        className="grid grid-cols-3 border-b border-[var(--blue-100)]"
      >
        {switches.map((item, index) => {
          const selected = item.key === view;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={selected}
              onClick={() => setView(item.key)}
              className={cn(
                "relative min-w-0 px-3 py-3.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none sm:px-5 sm:py-4",
                index > 0 && "border-l border-[var(--blue-100)]",
                selected
                  ? "bg-white"
                  : "bg-slate-50/70 hover:bg-[var(--blue-50)]/70",
              )}
            >
              <span
                className={cn(
                  "block truncate text-xs font-medium",
                  selected ? "text-brand-700" : "text-ink-muted",
                )}
              >
                {item.label}
              </span>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                {item.value === null ? (
                  <Skeleton className="h-7 w-12" />
                ) : (
                  <span className="text-xl font-bold leading-none tracking-tight tabular-nums text-[var(--blue-950)] sm:text-2xl">
                    {formatNumber(item.value)}
                  </span>
                )}
                {item.badge}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 bottom-0 h-0.5 bg-brand-600 transition-opacity duration-150 motion-reduce:transition-none",
                  selected ? "opacity-100" : "opacity-0",
                )}
              />
            </button>
          );
        })}
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-pretty text-xs text-ink-subtle">
            {t(`report.activity.hints.${view}`)}
          </p>
          {series.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
              {series.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full"
                    style={{ background: s.color }}
                  />
                  {s.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {!report ? (
          <div
            aria-busy="true"
            className="flex min-h-[220px] flex-1 items-end gap-2"
          >
            {[40, 65, 30, 80, 55, 70, 25, 60, 45, 75].map((h, i) => (
              <span
                key={i}
                className="block w-full animate-pulse rounded-t-md bg-slate-900/5 motion-reduce:animate-none"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        ) : !hasActivity ? (
          <p className="grid min-h-[220px] flex-1 place-items-center text-center text-sm text-ink-muted">
            {t("report.trend.noActivity")}
          </p>
        ) : (
          <figure
            role="img"
            aria-label={t("report.trend.chartLabel")}
            className="m-0 min-h-[220px] w-full flex-1 [&_*]:outline-none"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                accessibilityLayer={false}
                margin={{ top: 4, right: 4, left: -18, bottom: 0 }}
                barCategoryGap="24%"
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="3 4"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--line)" }}
                  minTickGap={20}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  tickFormatter={(value: number) => formatNumber(value)}
                />
                <Tooltip
                  cursor={{ fill: "var(--blue-50)", opacity: 0.8 }}
                  content={(props) => (
                    <ChartTooltip {...props} series={series} />
                  )}
                />
                {series.map((s, index) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.label}
                    stackId="day"
                    fill={s.color}
                    maxBarSize={22}
                    radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </figure>
        )}

        {report && hasActivity && (
          <details className="group mt-3 text-sm">
            <summary className="w-fit cursor-pointer list-none text-xs font-medium text-brand-700 hover:text-brand-900 [&::-webkit-details-marker]:hidden">
              {t("report.trend.showTable")}
            </summary>
            <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-[var(--blue-100)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    <th
                      scope="col"
                      className="px-3 py-2 font-medium text-ink-subtle"
                    >
                      {t("report.trend.date")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-medium text-ink-subtle"
                    >
                      {t("report.trend.conversations")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-medium text-ink-subtle"
                    >
                      {t("report.trend.records")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-medium text-ink-subtle"
                    >
                      {t("report.trend.turns")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-medium text-ink-subtle"
                    >
                      {t("report.trend.failedTurns")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--blue-100)]">
                  {rows.map((row) => (
                    <tr key={row.date}>
                      <th
                        scope="row"
                        className="px-3 py-1.5 font-normal text-ink-muted"
                      >
                        {formatDate(row.date)}
                      </th>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatNumber(row.conversations)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatNumber(row.programs + row.courses + row.classes)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatNumber(row.succeeded + row.failed)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatNumber(row.failed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

function ChartTooltip({
  active,
  payload,
  series,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: unknown }>;
  series: { key: keyof ChartRow; label: string; color: string }[];
}) {
  const row = payload?.[0]?.payload as ChartRow | undefined;
  if (!active || !row) return null;
  return (
    <div className="min-w-40 rounded-xl border border-[var(--blue-100)] bg-white/95 px-3 py-2 text-xs shadow-[0_10px_30px_rgb(8_46_79/0.10)] backdrop-blur-sm">
      <p className="mb-1.5 font-semibold text-ink">{formatDate(row.date)}</p>
      <ul className="space-y-1">
        {[...series].reverse().map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ background: s.color }}
              />
              {s.label}
            </span>
            <span className="font-semibold tabular-nums text-ink">
              {formatNumber(Number(row[s.key]))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How well the assistant answers: four numbers with their change, each with a line on what it counts. */
function QualityCard({
  report,
  className,
}: {
  report: ClassAssistantReport | undefined;
  className?: string;
}) {
  const { t } = useTranslation("classAssistant");
  const seconds = useSeconds();
  const empty = t("stats.noValue");
  const s = report?.summary;
  const p = report?.previous;
  const rated = s ? s.thumbsUp + s.thumbsDown : 0;

  return (
    <Panel
      className={cn(bentoCls, className)}
      title={t("report.quality.title")}
      description={t("report.quality.description")}
    >
      {!report || !s || !p ? (
        <div aria-busy="true" className="space-y-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-1.5 w-full" />
            </div>
          ))}
        </div>
      ) : (
        <ul className="flex h-full flex-col justify-between divide-y divide-[var(--blue-100)]">
          <QualityRow
            label={t("report.quality.completion")}
            value={percent(s.completionRate)}
            delta={
              <DeltaPill
                current={s.conversations > 0 ? s.completionRate : null}
                previous={p.conversations > 0 ? p.completionRate : null}
                better="up"
                format={percent}
              />
            }
            hint={t("report.quality.completionHint")}
          >
            <Meter parts={[{ value: s.completionRate, color: "#34b37a" }]} />
          </QualityRow>
          <QualityRow
            label={t("report.quality.satisfaction")}
            value={
              report.feedback.positiveRate === null
                ? empty
                : percent(report.feedback.positiveRate)
            }
            delta={
              <DeltaPill
                current={report.feedback.positiveRate}
                previous={p.positiveRate}
                better="up"
                format={percent}
              />
            }
            hint={
              rated > 0
                ? t("report.quality.satisfactionHint", {
                    up: formatNumber(s.thumbsUp),
                    down: formatNumber(s.thumbsDown),
                  })
                : t("report.quality.noRatings")
            }
          >
            {rated > 0 && (
              <Meter
                parts={[{ value: s.thumbsUp / rated, color: "#34b37a" }]}
              />
            )}
          </QualityRow>
          <QualityRow
            label={t("report.quality.response")}
            value={
              s.averageResponseSeconds === null
                ? empty
                : seconds(s.averageResponseSeconds)
            }
            delta={
              <DeltaPill
                current={s.averageResponseSeconds}
                previous={p.averageResponseSeconds}
                better="down"
                format={seconds}
              />
            }
            hint={t("report.quality.responseHint")}
          />
          <QualityRow
            label={t("report.quality.errors")}
            value={formatNumber(s.aiErrors)}
            valueTone={s.aiErrors > 0 ? "text-amber-700" : undefined}
            delta={
              <DeltaPill
                current={s.aiErrors}
                previous={p.aiErrors}
                better="down"
                format={count}
              />
            }
            hint={
              report.errors.length === 0
                ? t("report.quality.noErrors")
                : undefined
            }
          >
            {report.errors.length > 0 && (
              <ul className="mt-0.5 space-y-1">
                {report.errors.map((row, index) => (
                  <li
                    key={row.errorCode}
                    className="flex items-center justify-between gap-3 text-xs"
                    title={row.errorCode}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-muted">
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full"
                        style={{
                          background:
                            ERROR_COLORS[
                              Math.min(index, ERROR_COLORS.length - 1)
                            ],
                        }}
                      />
                      <span className="truncate">
                        {row.errorCode in ERROR_LABEL_KEYS
                          ? t(
                              ERROR_LABEL_KEYS[
                                row.errorCode as keyof typeof ERROR_LABEL_KEYS
                              ],
                            )
                          : row.errorCode}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatNumber(row.count)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </QualityRow>
        </ul>
      )}
    </Panel>
  );
}

function QualityRow({
  label,
  value,
  valueTone,
  delta,
  hint,
  children,
}: {
  label: string;
  value: string;
  valueTone?: string;
  delta: ReactNode;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <li className="grid gap-2 py-3.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 text-sm text-ink-muted">{label}</span>
        <span className="flex shrink-0 items-center gap-2">
          <span
            className={cn(
              "text-lg font-bold leading-none tabular-nums text-[var(--blue-950)]",
              valueTone,
            )}
          >
            {value}
          </span>
          {delta}
        </span>
      </div>
      {children}
      {hint && <p className="text-pretty text-xs text-ink-subtle">{hint}</p>}
    </li>
  );
}

/** A thin bar split into parts that add up to at most the whole width. */
function Meter({ parts }: { parts: { value: number; color: string }[] }) {
  return (
    <div
      aria-hidden="true"
      className="flex h-1.5 overflow-hidden rounded-full bg-slate-100"
    >
      {parts.map((part, index) => (
        <span
          key={index}
          className="h-full first:rounded-l-full last:rounded-r-full"
          style={{
            width: `${Math.max(0, Math.min(1, part.value)) * 100}%`,
            background: part.color,
          }}
        />
      ))}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3 px-4 sm:px-5">
      {[0, 1, 2].map((i) => (
        <Skeleton
          key={i}
          className={cn("h-10", i === 2 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}

function EmptyRows({ title, body }: { title: string; body: string }) {
  return (
    <div className="px-4 py-8 text-center sm:px-5">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="mt-0.5 text-sm text-ink-muted">{body}</p>
    </div>
  );
}

/** A label above its value, for the phone layout of a table row. */
function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
        {children}
      </dd>
    </div>
  );
}

function ModelsCard({ report }: { report: ClassAssistantReport | undefined }) {
  const { t } = useTranslation("classAssistant");
  const seconds = useSeconds();
  const empty = t("stats.noValue");
  const unknown = t("report.models.unknown");
  const orEmpty = (value: number | null) =>
    value === null ? empty : seconds(value);
  const steps = (value: number | null) =>
    value === null
      ? empty
      : formatNumber(value, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
  const rows = report?.byModel ?? [];
  const keyOf = (row: ClassAssistantModelRow) =>
    `${row.path}|${row.model ?? ""}|${row.promptVersion ?? ""}`;

  const flow = (row: ClassAssistantModelRow) => (
    <div className="min-w-0">
      <p className="font-medium text-ink">
        {t(`report.models.paths.${row.path}`)}
      </p>
      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
        <span className="font-mono">{row.model ?? unknown}</span>
        <span className="rounded-md bg-slate-100 px-1.5 py-px text-[11px] text-ink-muted">
          {t("report.models.prompt", { version: row.promptVersion ?? unknown })}
        </span>
      </p>
    </div>
  );
  const success = (row: ClassAssistantModelRow) => (
    <div className="inline-grid justify-items-end gap-1">
      <span className="font-medium tabular-nums text-ink">
        {formatPercent(row.successRate)}
      </span>
      <span
        aria-hidden="true"
        className="h-1 w-14 overflow-hidden rounded-full bg-slate-100"
      >
        <span
          className="block h-full rounded-full"
          style={{
            width: `${Math.max(0, Math.min(1, row.successRate)) * 100}%`,
            background: row.successRate >= 0.9 ? "#34b37a" : "#f59e0b",
          }}
        />
      </span>
    </div>
  );

  return (
    <Panel
      flush
      className={bentoCls}
      title={t("report.models.title")}
      description={t("report.models.description")}
      action={
        report ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs text-ink-muted">
            <Coins className="size-3.5 text-brand-700" aria-hidden="true" />
            {t("report.models.tokensTotal", {
              input: formatNumber(report.summary.inputTokens),
              output: formatNumber(report.summary.outputTokens),
            })}
          </span>
        ) : undefined
      }
    >
      {!report ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyRows
          title={t("report.models.empty")}
          body={t("report.models.emptyDescription")}
        />
      ) : (
        <>
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-y border-[var(--blue-100)] bg-slate-50/70">
                  <th scope="col" className={thCls}>
                    {t("report.models.flow")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.models.turns")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.models.successRate")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.models.response")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.models.tokens")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.models.averageSteps")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.models.fallbacks")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--blue-100)]">
                {rows.map((row) => (
                  <tr
                    key={keyOf(row)}
                    className="transition-colors hover:bg-[var(--blue-50)]/50"
                  >
                    <td className={tdCls}>{flow(row)}</td>
                    <td
                      className={cn(
                        tdCls,
                        "text-right font-medium tabular-nums text-ink",
                      )}
                    >
                      {formatNumber(row.turns)}
                    </td>
                    <td className={cn(tdCls, "text-right")}>{success(row)}</td>
                    <td className={cn(tdCls, "whitespace-nowrap text-right")}>
                      <p className="font-medium tabular-nums text-ink">
                        {orEmpty(row.averageLatencySeconds)}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-ink-subtle">
                        {t("report.models.p95", {
                          value: orEmpty(row.p95LatencySeconds),
                        })}
                      </p>
                    </td>
                    <td className={cn(tdCls, "whitespace-nowrap text-right")}>
                      <p className="tabular-nums text-ink">
                        {t("report.models.tokensIn", {
                          value: formatNumber(row.inputTokens),
                        })}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-ink-subtle">
                        {t("report.models.tokensOut", {
                          value: formatNumber(row.outputTokens),
                        })}
                      </p>
                    </td>
                    <td
                      className={cn(tdCls, "text-right tabular-nums text-ink")}
                    >
                      {steps(row.averageToolHops)}
                    </td>
                    <td
                      className={cn(tdCls, "text-right tabular-nums text-ink")}
                    >
                      {formatNumber(row.fallbackModelTurns)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-[var(--blue-100)] border-t border-[var(--blue-100)] md:hidden">
            {rows.map((row) => (
              <li key={keyOf(row)} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  {flow(row)}
                  {success(row)}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-3">
                  <Stat label={t("report.models.turns")}>
                    {formatNumber(row.turns)}
                  </Stat>
                  <Stat label={t("report.models.response")}>
                    {orEmpty(row.averageLatencySeconds)}
                  </Stat>
                  <Stat label={t("report.models.fallbacks")}>
                    {formatNumber(row.fallbackModelTurns)}
                  </Stat>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts.length > 1 ? parts[parts.length - 2][0] : "";
  return (first + parts[parts.length - 1][0]).toUpperCase();
}

function UsersCard({
  days,
  pageNumber,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  days: number;
  pageNumber: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const { t } = useTranslation("classAssistant");
  const users = useQuery({
    queryKey: classAssistantKeys.reportUsers(days, pageNumber, pageSize),
    queryFn: ({ signal }) =>
      classAssistantApi.getReportUsers(
        { days, pageNumber, pageSize },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });
  const roleLabels: Record<string, string> = {
    Admin: t("report.roles.Admin"),
    Coordinator: t("report.roles.Coordinator"),
  };
  // Measured from when the list arrived, so a render never reads the clock.
  const now = users.dataUpdatedAt;
  const ago = (iso: string) =>
    t("report.users.ago", {
      age: formatAge(
        Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000)),
      ),
    });
  const created = (row: ClassAssistantUserUsage) =>
    row.programsCreated + row.coursesCreated + row.classesCreated;
  const breakdown = (row: ClassAssistantUserUsage) =>
    t("report.users.createdBreakdown", {
      programs: formatNumber(row.programsCreated),
      courses: formatNumber(row.coursesCreated),
      classes: formatNumber(row.classesCreated),
    });

  const person = (row: ClassAssistantUserUsage) => (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-100">
        {row.fullName ? initials(row.fullName) : "?"}
      </span>
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">
          {row.fullName || t("report.users.unknownUser")}
        </p>
        <p className="truncate text-xs text-ink-subtle">
          {roleLabels[row.role] ?? row.role}
        </p>
      </div>
    </div>
  );
  const failures = (row: ClassAssistantUserUsage) =>
    row.failedTurns > 0 ? (
      <span className="text-amber-700">
        {t("report.users.failed", { count: row.failedTurns })}
      </span>
    ) : (
      t("report.users.noFailed")
    );
  const rating = (row: ClassAssistantUserUsage) => (
    <span className="inline-flex items-center justify-end gap-3 tabular-nums">
      <span
        className="inline-flex items-center gap-1"
        title={t("report.users.thumbsUp")}
      >
        <ThumbsUp className="size-3.5 text-emerald-600" aria-hidden="true" />
        <span aria-hidden="true">{formatNumber(row.thumbsUp)}</span>
        <span className="sr-only">{`${t("report.users.thumbsUp")}: ${formatNumber(row.thumbsUp)}`}</span>
      </span>
      <span
        className="inline-flex items-center gap-1"
        title={t("report.users.thumbsDown")}
      >
        <ThumbsDown className="size-3.5 text-red-500" aria-hidden="true" />
        <span aria-hidden="true">{formatNumber(row.thumbsDown)}</span>
        <span className="sr-only">{`${t("report.users.thumbsDown")}: ${formatNumber(row.thumbsDown)}`}</span>
      </span>
    </span>
  );

  return (
    <Panel
      flush
      className={bentoCls}
      title={t("report.users.title")}
      description={t("report.users.description")}
    >
      {users.isPending ? (
        <TableSkeleton />
      ) : users.isError ? (
        <LoadFailed
          title={t("report.usersLoadError")}
          retrying={users.isFetching}
          onRetry={() => void users.refetch()}
          className="px-4 sm:px-5"
        />
      ) : users.data.items.length === 0 ? (
        <EmptyRows
          title={t("report.users.empty")}
          body={t("report.users.emptyDescription")}
        />
      ) : (
        <div
          aria-busy={users.isFetching}
          className={cn(
            "transition-opacity duration-200 motion-reduce:transition-none",
            users.isPlaceholderData && "opacity-60",
          )}
        >
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-y border-[var(--blue-100)] bg-slate-50/70">
                  <th scope="col" className={thCls}>
                    {t("report.users.user")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.users.conversations")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.users.created")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.users.turns")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.users.rating")}
                  </th>
                  <th scope="col" className={cn(thCls, "text-right")}>
                    {t("report.users.lastUsed")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--blue-100)]">
                {users.data.items.map((row) => (
                  <tr
                    key={row.userId}
                    className="transition-colors hover:bg-[var(--blue-50)]/50"
                  >
                    <td className={cn(tdCls, "align-middle")}>{person(row)}</td>
                    <td
                      className={cn(
                        tdCls,
                        "align-middle text-right font-medium tabular-nums text-ink",
                      )}
                    >
                      {formatNumber(row.conversations)}
                    </td>
                    <td className={cn(tdCls, "text-right")}>
                      <p className="font-medium tabular-nums text-ink">
                        {formatNumber(created(row))}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {breakdown(row)}
                      </p>
                    </td>
                    <td className={cn(tdCls, "text-right")}>
                      <p className="font-medium tabular-nums text-ink">
                        {formatNumber(row.turns)}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {failures(row)}
                      </p>
                    </td>
                    <td
                      className={cn(
                        tdCls,
                        "align-middle text-right text-ink-muted",
                      )}
                    >
                      {rating(row)}
                    </td>
                    <td
                      className={cn(tdCls, "whitespace-nowrap text-right")}
                      title={formatDateTime(row.lastUsedAt, "HH:mm DD/MM/YYYY")}
                    >
                      <p className="text-ink">{ago(row.lastUsedAt)}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-ink-subtle">
                        {formatDateTime(row.lastUsedAt, "HH:mm, DD/MM")}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-[var(--blue-100)] border-t border-[var(--blue-100)] md:hidden">
            {users.data.items.map((row) => (
              <li key={row.userId} className="px-4 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  {person(row)}
                  <span className="shrink-0 text-xs text-ink-subtle">
                    {ago(row.lastUsedAt)}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-3">
                  <Stat label={t("report.users.conversations")}>
                    {formatNumber(row.conversations)}
                  </Stat>
                  <Stat label={t("report.users.created")}>
                    {formatNumber(created(row))}
                  </Stat>
                  <Stat label={t("report.users.turns")}>
                    {formatNumber(row.turns)}
                  </Stat>
                </dl>
                <div className="mt-2.5 flex items-center justify-between gap-3 text-xs text-ink-subtle">
                  <span>{failures(row)}</span>
                  {rating(row)}
                </div>
              </li>
            ))}
          </ul>

          <div className="border-t border-[var(--blue-100)] px-4 pt-4 sm:px-5">
            <Pagination
              page={pageNumber}
              totalPages={users.data.totalPages}
              totalCount={users.data.totalCount}
              pageSize={pageSize}
              disabled={users.isFetching}
              onChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}
