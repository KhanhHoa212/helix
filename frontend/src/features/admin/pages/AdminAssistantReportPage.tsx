import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  Clock,
  Coins,
  Layers3,
  Library,
  Minus,
  School,
  Target,
  ThumbsDown,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import {
  DataTable,
  PageHeader,
  Section,
  type DataTableColumn,
} from "@/components/ui";
import { classAssistantApi } from "@/features/class-assistant/api/classAssistantApi";
import { classAssistantKeys } from "@/features/class-assistant/api/classAssistantKeys";
import type {
  ClassAssistantDailyPoint,
  ClassAssistantErrorRow,
  ClassAssistantModelRow,
  ClassAssistantReport,
  ClassAssistantStats,
  ClassAssistantUserUsage,
} from "@/features/class-assistant/types";
import { useUrlListState } from "@/features/admin/hooks/useUrlListState";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";
import { formatDate, formatDateTime } from "@/shared/utils/date";

const PERIODS = ["7", "30", "90", "365"] as const;
type Period = (typeof PERIODS)[number];
type ReportFilters = { days: Period };
const FILTER_PARSERS = {
  days: (raw: string | null): Period =>
    PERIODS.find((period) => period === raw) ?? "30",
};
const FILTER_DEFAULTS: ReportFilters = { days: "30" };

const CHART = {
  brand: "#1392ec",
  success: "#237a47",
  danger: "#d9480f",
  grid: "#e8eff4",
  axis: "#708695",
};
const AXIS_TICK = { fontSize: 11, fill: CHART.axis };

type DeltaGood = "up" | "down" | null;

/** One headline number with the change against the previous period of the same length. */
interface Kpi {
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

function Delta({ kpi }: { kpi: Kpi }) {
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

function KpiTile({ kpi }: { kpi: Kpi }) {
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

function buildKpis(
  summary: ClassAssistantStats,
  previous: ClassAssistantStats,
  feedbackPositive: number | null,
  previousPositive: number | null,
  t: (key: string, options?: Record<string, unknown>) => string,
): Kpi[] {
  const count = (value: number) => formatNumber(value);
  const seconds = (value: number) =>
    t("stats.seconds", {
      value: formatNumber(value, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    });
  const empty = t("stats.noValue");
  const tokens = (stats: ClassAssistantStats) =>
    stats.inputTokens + stats.outputTokens;
  return [
    {
      key: "conversations",
      label: t("stats.conversations"),
      icon: Bot,
      value: count(summary.conversations),
      current: summary.conversations,
      previous: previous.conversations,
      good: "up",
      format: count,
    },
    {
      key: "programs",
      label: t("stats.programsCreated"),
      icon: Layers3,
      value: count(summary.programsCreated),
      current: summary.programsCreated,
      previous: previous.programsCreated,
      good: "up",
      format: count,
    },
    {
      key: "courses",
      label: t("stats.coursesCreated"),
      icon: Library,
      value: count(summary.coursesCreated),
      current: summary.coursesCreated,
      previous: previous.coursesCreated,
      good: "up",
      format: count,
    },
    {
      key: "classes",
      label: t("stats.classesCreated"),
      icon: School,
      value: count(summary.classesCreated),
      current: summary.classesCreated,
      previous: previous.classesCreated,
      good: "up",
      format: count,
    },
    {
      key: "completion",
      label: t("stats.completionRate"),
      icon: Target,
      value: formatPercent(summary.completionRate),
      // A period with no conversations has no rate to compare.
      current: summary.conversations > 0 ? summary.completionRate : null,
      previous: previous.conversations > 0 ? previous.completionRate : null,
      good: "up",
      format: (value) => formatPercent(value),
    },
    {
      key: "response",
      label: t("stats.averageResponse"),
      icon: Clock,
      value:
        summary.averageResponseSeconds === null
          ? empty
          : seconds(summary.averageResponseSeconds),
      current: summary.averageResponseSeconds,
      previous: previous.averageResponseSeconds,
      good: "down",
      format: seconds,
    },
    {
      key: "errors",
      label: t("stats.aiErrors"),
      icon: AlertTriangle,
      value: count(summary.aiErrors),
      current: summary.aiErrors,
      previous: previous.aiErrors,
      good: "down",
      format: count,
    },
    {
      key: "tokens",
      label: t("stats.tokens"),
      icon: Coins,
      value: `${count(summary.inputTokens)} / ${count(summary.outputTokens)}`,
      current: tokens(summary),
      previous: tokens(previous),
      good: null,
      format: count,
    },
    {
      key: "positive",
      label: t("stats.positiveRate"),
      icon: ThumbsUp,
      value:
        feedbackPositive === null ? empty : formatPercent(feedbackPositive),
      current: feedbackPositive,
      previous: previousPositive,
      good: "up",
      format: (value) => formatPercent(value),
    },
  ];
}

interface TrendRow {
  date: string;
  label: string;
  conversations: number;
  records: number;
  failedTurns: number;
  turns: number;
}

function toTrend(daily: ClassAssistantDailyPoint[]): TrendRow[] {
  return daily.map((day) => ({
    date: day.date,
    label: formatDate(day.date, "DD/MM"),
    conversations: day.conversationsStarted,
    records: day.programsCreated + day.coursesCreated + day.classesCreated,
    failedTurns: day.failedTurns,
    turns: day.turns,
  }));
}

function TrendChart({ daily }: { daily: ClassAssistantDailyPoint[] }) {
  const { t } = useTranslation("classAssistant");
  const data = useMemo(() => toTrend(daily), [daily]);
  const hasActivity = data.some(
    (row) => row.conversations + row.records + row.failedTurns + row.turns > 0,
  );
  if (!hasActivity)
    return (
      <p className="m-0 px-5 py-8 text-center text-sm text-ink-muted">
        {t("report.trend.noActivity")}
      </p>
    );

  return (
    <div className="px-5 pb-4 pt-5">
      <div
        className="h-72"
        role="img"
        aria-label={t("report.trend.chartLabel")}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke={CHART.grid}
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              allowDecimals={false}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => formatNumber(value)}
            />
            <Tooltip
              cursor={{ fill: CHART.grid, opacity: 0.6 }}
              formatter={(value) => formatNumber(Number(value))}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            <Bar
              dataKey="conversations"
              name={t("report.trend.conversations")}
              fill={CHART.brand}
              radius={[3, 3, 0, 0]}
              maxBarSize={22}
            />
            <Bar
              dataKey="records"
              name={t("report.trend.records")}
              fill={CHART.success}
              radius={[3, 3, 0, 0]}
              maxBarSize={22}
            />
            <Line
              dataKey="failedTurns"
              name={t("report.trend.failedTurns")}
              type="monotone"
              stroke={CHART.danger}
              strokeWidth={2}
              strokeDasharray="5 3"
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-brand-800">
          {t("report.trend.showTable")}
        </summary>
        <div className="mt-3 max-h-72 overflow-auto rounded-md border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-surface-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-bold">
                  {t("report.trend.date")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("report.trend.conversations")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("report.trend.records")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("report.trend.turns")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("report.trend.failedTurns")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.date} className="border-t border-line">
                  <th scope="row" className="px-3 py-1.5 font-medium">
                    {formatDate(row.date)}
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatNumber(row.conversations)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatNumber(row.records)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatNumber(row.turns)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatNumber(row.failedTurns)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

type ModelTableRow = ClassAssistantModelRow & { key: string };
type ErrorTableRow = ClassAssistantErrorRow & { label: string };

function ModelTable({ rows }: { rows: ClassAssistantModelRow[] }) {
  const { t } = useTranslation("classAssistant");
  const unknown = t("report.models.unknown");
  const empty = t("stats.noValue");
  const seconds = (value: number | null) =>
    value === null
      ? empty
      : t("stats.seconds", {
          value: formatNumber(value, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
        });
  const tableRows: ModelTableRow[] = rows.map((row) => ({
    ...row,
    key: `${row.path}|${row.model ?? ""}|${row.promptVersion ?? ""}`,
  }));
  const columns: DataTableColumn<ModelTableRow>[] = [
    {
      key: "path",
      label: t("report.models.path"),
      render: (row) => t(`report.models.paths.${row.path}`),
    },
    {
      key: "model",
      label: t("report.models.model"),
      render: (row) => (
        <span className="font-mono text-xs">{row.model ?? unknown}</span>
      ),
    },
    {
      key: "promptVersion",
      label: t("report.models.promptVersion"),
      render: (row) => (
        <span className="font-mono text-xs">
          {row.promptVersion ?? unknown}
        </span>
      ),
    },
    {
      key: "turns",
      label: t("report.models.turns"),
      align: "right",
      render: (row) => formatNumber(row.turns),
    },
    {
      key: "successRate",
      label: t("report.models.successRate"),
      align: "right",
      render: (row) => formatPercent(row.successRate),
    },
    {
      key: "averageLatency",
      label: t("report.models.averageLatency"),
      align: "right",
      render: (row) => seconds(row.averageLatencySeconds),
    },
    {
      key: "p95Latency",
      label: t("report.models.p95Latency"),
      align: "right",
      render: (row) => seconds(row.p95LatencySeconds),
    },
    {
      key: "tokens",
      label: t("report.models.tokens"),
      align: "right",
      render: (row) =>
        `${formatNumber(row.inputTokens)} / ${formatNumber(row.outputTokens)}`,
    },
    {
      key: "averageSteps",
      label: t("report.models.averageSteps"),
      align: "right",
      render: (row) =>
        row.averageToolHops === null
          ? empty
          : formatNumber(row.averageToolHops, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
    },
    {
      key: "fallbacks",
      label: t("report.models.fallbacks"),
      align: "right",
      render: (row) => formatNumber(row.fallbackModelTurns),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={tableRows}
      rowKey="key"
      emptyTitle={t("report.models.empty")}
      emptyText={t("report.models.emptyDescription")}
    />
  );
}

function ErrorTable({ rows }: { rows: ClassAssistantErrorRow[] }) {
  const { t } = useTranslation("classAssistant");
  const labels: Record<string, string> = {
    ASSISTANT_AI_TIMEOUT: t("report.errors.labels.ASSISTANT_AI_TIMEOUT"),
    ASSISTANT_AI_FAILED: t("report.errors.labels.ASSISTANT_AI_FAILED"),
    ASSISTANT_AI_INVALID_RESULT: t(
      "report.errors.labels.ASSISTANT_AI_INVALID_RESULT",
    ),
    ASSISTANT_NOT_CONFIGURED: t(
      "report.errors.labels.ASSISTANT_NOT_CONFIGURED",
    ),
  };
  const tableRows: ErrorTableRow[] = rows.map((row) => ({
    ...row,
    label: labels[row.errorCode] ?? row.errorCode,
  }));
  const columns: DataTableColumn<ErrorTableRow>[] = [
    { key: "label", label: t("report.errors.label") },
    {
      key: "errorCode",
      label: t("report.errors.code"),
      render: (row) => (
        <span className="font-mono text-xs">{row.errorCode}</span>
      ),
    },
    {
      key: "count",
      label: t("report.errors.count"),
      align: "right",
      render: (row) => formatNumber(row.count),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={tableRows}
      rowKey="errorCode"
      emptyTitle={t("report.errors.empty")}
      emptyText={t("report.errors.emptyDescription")}
    />
  );
}

function Count({
  icon: Icon,
  value,
  label,
}: {
  icon: LucideIcon;
  value: number;
  label: string;
}) {
  return (
    <span className="inline-flex items-center justify-end gap-1 tabular-nums">
      <Icon className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
      <span aria-hidden="true">{formatNumber(value)}</span>
      <span className="sr-only">{`${label}: ${formatNumber(value)}`}</span>
    </span>
  );
}

function UsersSection({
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
  const columns: DataTableColumn<ClassAssistantUserUsage>[] = [
    {
      key: "fullName",
      label: t("report.users.user"),
      render: (row) => (
        <strong className="text-xs font-bold text-ink">
          {row.fullName || t("report.users.unknownUser")}
        </strong>
      ),
    },
    {
      key: "role",
      label: t("report.users.role"),
      render: (row) => roleLabels[row.role] ?? row.role,
    },
    {
      key: "conversations",
      label: t("report.users.conversations"),
      align: "right",
      render: (row) => formatNumber(row.conversations),
    },
    {
      key: "programsCreated",
      label: t("report.users.programs"),
      align: "right",
      render: (row) => formatNumber(row.programsCreated),
    },
    {
      key: "coursesCreated",
      label: t("report.users.courses"),
      align: "right",
      render: (row) => formatNumber(row.coursesCreated),
    },
    {
      key: "classesCreated",
      label: t("report.users.classes"),
      align: "right",
      render: (row) => formatNumber(row.classesCreated),
    },
    {
      key: "turns",
      label: t("report.users.turns"),
      align: "right",
      render: (row) => formatNumber(row.turns),
    },
    {
      key: "failedTurns",
      label: t("report.users.errors"),
      align: "right",
      render: (row) => formatNumber(row.failedTurns),
    },
    {
      key: "feedback",
      label: (
        <span className="inline-flex items-center gap-2">
          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
          <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      ),
      dataLabel: `${t("report.users.thumbsUp")} / ${t("report.users.thumbsDown")}`,
      align: "right",
      render: (row) => (
        <span className="inline-flex items-center justify-end gap-3">
          <Count
            icon={ThumbsUp}
            value={row.thumbsUp}
            label={t("report.users.thumbsUp")}
          />
          <Count
            icon={ThumbsDown}
            value={row.thumbsDown}
            label={t("report.users.thumbsDown")}
          />
        </span>
      ),
    },
    {
      key: "lastUsedAt",
      label: t("report.users.lastUsed"),
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs">
          {formatDateTime(row.lastUsedAt, "HH:mm - DD/MM/YYYY")}
        </span>
      ),
    },
  ];

  return (
    <Section
      title={t("report.users.title")}
      description={t("report.users.description")}
    >
      {users.isPending ? (
        <SkeletonState rows={3} />
      ) : users.isError ? (
        <ErrorState
          error={normalizeApiError(users.error)}
          onRetry={() => void users.refetch()}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={users.data.items}
            rowKey="userId"
            emptyTitle={t("report.users.empty")}
            emptyText={t("report.users.emptyDescription")}
          />
          <div className="border-t border-line p-4">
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
        </>
      )}
    </Section>
  );
}

function ReportBody({ report }: { report: ClassAssistantReport }) {
  const { t } = useTranslation("classAssistant");
  const kpis = buildKpis(
    report.summary,
    report.previous,
    report.feedback.positiveRate,
    report.previous.positiveRate,
    t as unknown as (key: string, options?: Record<string, unknown>) => string,
  );
  const hasMetrics = report.metricsSince !== null;
  const limited =
    !hasMetrics ||
    new Date(report.metricsSince as string).getTime() >
      new Date(report.periodStart).getTime();

  return (
    <>
      <p className="mb-4 mt-0 text-xs text-ink-muted">
        {t("report.periodSummary", {
          days: report.days,
          date: formatDate(report.periodStart),
        })}
        {limited ? (
          <>
            {" "}
            <strong className="font-semibold text-ink">
              {hasMetrics
                ? t("report.metricsSince", {
                    date: formatDate(report.metricsSince),
                  })
                : t("report.metricsNone")}
            </strong>
          </>
        ) : null}
      </p>

      <div
        className="mb-6 grid grid-cols-3 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1"
        role="list"
      >
        {kpis.map((kpi) => (
          <KpiTile key={kpi.key} kpi={kpi} />
        ))}
      </div>

      <Section
        title={t("report.trend.title")}
        description={t("report.trend.description")}
      >
        <TrendChart daily={report.daily} />
      </Section>

      <Section
        title={t("report.models.title")}
        description={t("report.models.description")}
      >
        <ModelTable rows={report.byModel} />
      </Section>

      <Section title={t("report.errors.title")}>
        <ErrorTable rows={report.errors} />
      </Section>
    </>
  );
}

/** Admin-only report of the academic assistant. Counts, timings and tokens only: never any conversation content. */
export default function AdminAssistantReportPage() {
  const { t } = useTranslation("classAssistant");
  const list = useUrlListState(FILTER_PARSERS, FILTER_DEFAULTS);
  const days = Number(list.filters.days);
  const report = useQuery({
    queryKey: classAssistantKeys.report(days),
    queryFn: ({ signal }) => classAssistantApi.getReport(days, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        eyebrow={t("report.eyebrow")}
        title={t("report.title")}
        description={t("report.description")}
        actions={
          <StatusFilterTabs
            label={t("report.periodLabel")}
            value={list.filters.days}
            onChange={(value) => list.setFilters({ days: value as Period })}
            items={PERIODS.map((period) => ({
              value: period,
              label: t("report.periodOption", { days: period }),
            }))}
          />
        }
      />

      {report.isPending ? (
        <SkeletonState rows={6} />
      ) : report.isError ? (
        <ErrorState
          error={normalizeApiError(report.error)}
          onRetry={() => void report.refetch()}
        />
      ) : (
        <div
          aria-busy={report.isPlaceholderData}
          className={cn(report.isPlaceholderData && "opacity-70")}
        >
          <ReportBody report={report.data} />
        </div>
      )}

      <UsersSection
        days={days}
        pageNumber={list.pageNumber}
        pageSize={list.pageSize}
        onPageChange={list.setPageNumber}
        onPageSizeChange={list.setPageSize}
      />
    </>
  );
}
