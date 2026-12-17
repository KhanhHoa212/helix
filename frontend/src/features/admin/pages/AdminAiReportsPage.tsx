import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Info } from "lucide-react";
import { Link } from "react-router-dom";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import {
  DataTable,
  PageHeader,
  Section,
  type DataTableColumn,
} from "@/components/ui";
import { aiReportKeys, aiReportsApi } from "@/features/admin/api/aiReportsApi";
import AiOverviewModelTable from "@/features/admin/components/ai-reports/AiOverviewModelTable";
import AiRecentFailures from "@/features/admin/components/ai-reports/AiRecentFailures";
import AiFeatureStatusBadge from "@/features/admin/components/ai-reports/AiFeatureStatusBadge";
import AiUsageTrendChart from "@/features/admin/components/ai-reports/AiUsageTrendChart";
import { buildAiUsageKpis } from "@/features/admin/components/ai-reports/aiUsageKpis";
import {
  FILTER_DEFAULTS,
  FILTER_PARSERS,
  KpiTile,
  PERIODS,
  formatCompact,
  type LooseT,
  type Period,
} from "@/features/admin/components/ai-reports/reportShared";
import { useUrlListState } from "@/features/admin/hooks/useUrlListState";
import type {
  AiFeatureSummary,
  AiReportOverview,
} from "@/features/admin/types/aiReports";
import {
  AI_FEATURES,
  AI_FEATURE_GROUPS,
  featureInfo,
  featureReportPath,
} from "@/features/admin/utils/aiFeatures";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";
import { formatDate, formatDateTime } from "@/shared/utils/date";

function FeatureTable({ rows, tr }: { rows: AiFeatureSummary[]; tr: LooseT }) {
  const empty = tr("aiReports.stats.noValue");
  const columns: DataTableColumn<AiFeatureSummary>[] = [
    {
      key: "feature",
      label: tr("aiReports.columns.feature"),
      render: (row) => {
        const Icon = featureInfo(row.feature).icon;
        const description = tr(`aiReports.features.${row.feature}.description`);
        return (
          <Link
            to={featureReportPath(row.feature)}
            className="group flex min-w-0 items-start gap-2.5 no-underline"
          >
            <Icon
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-700"
              aria-hidden="true"
            />
            <span className="min-w-0">
              <strong className="block text-xs font-bold text-ink group-hover:text-brand-800">
                {tr(`aiReports.features.${row.feature}.name`)}
              </strong>
              <span
                className="line-clamp-2 text-xs font-normal text-ink-muted"
                title={description}
              >
                {description}
              </span>
            </span>
          </Link>
        );
      },
    },
    {
      key: "provider",
      label: tr("aiReports.columns.provider"),
      headerClassName: "whitespace-normal",
      render: (row) => (
        <span className="text-xs">
          <span className="font-semibold">
            {tr(`aiReports.provider.${row.provider}`)}
          </span>
          {row.models.length > 0 ? (
            <span className="block font-mono text-[11px] text-ink-muted">
              {row.models.join(", ")}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "status",
      label: (
        <span
          className="cursor-help"
          title={tr("aiReports.columns.statusHint")}
        >
          {tr("aiReports.columns.status")}
          {"\u00a0"}
          <Info
            className="inline-block size-3 align-[-2px]"
            aria-hidden="true"
          />
        </span>
      ),
      dataLabel: tr("aiReports.columns.status"),
      headerClassName: "whitespace-normal",
      render: (row) => <AiFeatureStatusBadge status={row.status} />,
    },
    {
      key: "operations",
      label: tr("aiReports.columns.operations"),
      align: "right",
      render: (row) => formatNumber(row.totals.operations),
    },
    {
      key: "successRate",
      label: tr("aiReports.columns.successRate"),
      align: "right",
      render: (row) =>
        row.totals.successRate === null
          ? empty
          : formatPercent(row.totals.successRate),
    },
    {
      key: "latency",
      label: tr("aiReports.columns.averageLatency"),
      align: "right",
      render: (row) =>
        row.totals.averageLatencySeconds === null
          ? empty
          : tr("aiReports.stats.seconds", {
              value: formatNumber(row.totals.averageLatencySeconds, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }),
            }),
    },
    {
      key: "tokens",
      label: tr("aiReports.columns.tokens"),
      align: "right",
      render: (row) =>
        formatCompact(
          row.totals.inputTokens +
            row.totals.outputTokens +
            row.totals.thinkingTokens,
        ),
    },
    {
      key: "users",
      label: tr("aiReports.columns.users"),
      align: "right",
      render: (row) => formatNumber(row.totals.distinctUsers),
    },
    {
      key: "lastUsedAt",
      label: tr("aiReports.columns.lastUsed"),
      render: (row) =>
        row.lastUsedAt ? (
          <span className="whitespace-nowrap font-mono text-xs">
            {formatDateTime(row.lastUsedAt, "HH:mm - DD/MM/YYYY")}
          </span>
        ) : (
          empty
        ),
    },
    {
      key: "open",
      label: <span className="sr-only">{tr("aiReports.columns.open")}</span>,
      dataLabel: tr("aiReports.columns.open"),
      align: "right",
      render: (row) => (
        <Link
          to={featureReportPath(row.feature)}
          className="inline-flex text-brand-700 hover:text-brand-900"
          aria-label={`${tr("aiReports.columns.open")}: ${tr(`aiReports.features.${row.feature}.name`)}`}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey="feature"
      emptyTitle={tr("aiReports.overview.emptyGroup")}
    />
  );
}

function OverviewBody({ report }: { report: AiReportOverview }) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  const kpis = buildAiUsageKpis(report.totals, report.previous, tr);
  const byFeature = new Map(report.features.map((row) => [row.feature, row]));

  return (
    <>
      <p className="mb-4 mt-0 text-xs text-ink-muted">
        {t("aiReports.periodSummary", { days: report.days })}{" "}
        <strong className="font-semibold text-ink">
          {report.metricsSince
            ? t("aiReports.dataSince", {
                date: formatDate(report.metricsSince),
              })
            : t("aiReports.dataNone")}
        </strong>
      </p>

      <AiRecentFailures features={report.features} />

      <div
        className="mb-6 grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1"
        role="list"
      >
        {kpis.map((kpi) => (
          <KpiTile key={kpi.key} kpi={kpi} />
        ))}
      </div>

      <Section
        title={t("aiReports.trend.title")}
        description={t("aiReports.trend.description")}
      >
        <AiUsageTrendChart daily={report.daily} />
      </Section>

      <Section
        title={tr("aiReports.models.title")}
        description={tr("aiReports.models.overviewDescription")}
      >
        <AiOverviewModelTable rows={report.byModel} />
      </Section>

      {AI_FEATURE_GROUPS.map((group) => {
        const rows = AI_FEATURES.filter((item) => item.group === group).flatMap(
          (item) => byFeature.get(item.feature) ?? [],
        );
        return (
          <Section
            key={group}
            title={tr(`aiReports.groups.${group}.title`)}
            description={tr(`aiReports.groups.${group}.description`)}
          >
            <FeatureTable rows={rows} tr={tr} />
          </Section>
        );
      })}
    </>
  );
}

/** Admin-only overview of every AI task: counts, tokens, latency and failures. Never any prompt or answer content. */
export default function AdminAiReportsPage() {
  const { t } = useTranslation("admin");
  const list = useUrlListState(FILTER_PARSERS, FILTER_DEFAULTS);
  const days = Number(list.filters.days);
  const report = useQuery({
    queryKey: aiReportKeys.overview(days),
    queryFn: ({ signal }) => aiReportsApi.getOverview(days, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        eyebrow={t("aiReports.eyebrow")}
        title={t("aiReports.title")}
        description={t("aiReports.description")}
        actions={
          <StatusFilterTabs
            label={t("aiReports.periodLabel")}
            value={list.filters.days}
            onChange={(value) => list.setFilters({ days: value as Period })}
            items={PERIODS.map((period) => ({
              value: period,
              label: t("aiReports.periodOption", { days: period }),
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
          <OverviewBody report={report.data} />
        </div>
      )}
    </>
  );
}
