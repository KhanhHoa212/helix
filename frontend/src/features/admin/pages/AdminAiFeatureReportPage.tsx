import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import {
  ErrorState,
  SkeletonState,
  UnavailableState,
} from "@/components/common/AsyncStates";
import {
  DataTable,
  PageHeader,
  Section,
  type DataTableColumn,
} from "@/components/ui";
import { aiReportKeys, aiReportsApi } from "@/features/admin/api/aiReportsApi";
import AiErrorBreakdown from "@/features/admin/components/ai-reports/AiErrorBreakdown";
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
  AiFeature,
  AiFeatureReport,
  AiFeatureUserUsage,
  AiUsageModelRow,
} from "@/features/admin/types/aiReports";
import {
  AI_REPORTS_PATH,
  featureFromSlug,
} from "@/features/admin/utils/aiFeatures";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";
import { formatDate, formatDateTime } from "@/shared/utils/date";

function useLooseT(): LooseT {
  const { t } = useTranslation("admin");
  return t as unknown as LooseT;
}

function seconds(tr: LooseT, value: number | null): string {
  return value === null
    ? tr("aiReports.stats.noValue")
    : tr("aiReports.stats.seconds", {
        value: formatNumber(value, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }),
      });
}

function ModelTable({ rows }: { rows: AiUsageModelRow[] }) {
  const tr = useLooseT();
  const empty = tr("aiReports.stats.noValue");
  const columns: DataTableColumn<AiUsageModelRow>[] = [
    {
      key: "model",
      label: tr("aiReports.models.model"),
      render: (row) => (
        <span className="font-mono text-xs">
          {row.model ?? tr("aiReports.models.unknown")}
        </span>
      ),
    },
    {
      key: "operations",
      label: tr("aiReports.columns.operations"),
      align: "right",
      render: (row) => formatNumber(row.operations),
    },
    {
      key: "successRate",
      label: tr("aiReports.columns.successRate"),
      align: "right",
      render: (row) =>
        row.successRate === null ? empty : formatPercent(row.successRate),
    },
    {
      key: "averageLatency",
      label: tr("aiReports.columns.averageLatency"),
      align: "right",
      render: (row) => seconds(tr, row.averageLatencySeconds),
    },
    {
      key: "p95Latency",
      label: tr("aiReports.models.p95Latency"),
      align: "right",
      render: (row) => seconds(tr, row.p95LatencySeconds),
    },
    {
      key: "requests",
      label: tr("aiReports.stats.requests"),
      align: "right",
      render: (row) => formatNumber(row.requests),
    },
    {
      key: "tokens",
      label: tr("aiReports.models.tokens"),
      align: "right",
      render: (row) =>
        `${formatCompact(row.inputTokens)} / ${formatCompact(row.outputTokens)} / ${formatCompact(row.thinkingTokens)}`,
    },
    {
      key: "fallbacks",
      label: tr("aiReports.models.fallbacks"),
      align: "right",
      render: (row) => formatNumber(row.fallbackOperations),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey="model"
      emptyTitle={tr("aiReports.models.empty")}
      emptyText={tr("aiReports.models.emptyDescription")}
    />
  );
}

function UsersSection({
  feature,
  days,
  pageNumber,
  pageSize,
  systemOperations,
  onPageChange,
  onPageSizeChange,
}: {
  feature: AiFeature;
  days: number;
  pageNumber: number;
  pageSize: number;
  systemOperations: number | null;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const tr = useLooseT();
  const users = useQuery({
    queryKey: aiReportKeys.users(feature, days, pageNumber, pageSize),
    queryFn: ({ signal }) =>
      aiReportsApi.getFeatureUsers(
        feature,
        { days, pageNumber, pageSize },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });
  const columns: DataTableColumn<AiFeatureUserUsage>[] = [
    {
      key: "fullName",
      label: tr("aiReports.users.user"),
      render: (row) => (
        <span className="block min-w-0">
          <strong className="block text-xs font-bold text-ink">
            {row.fullName || tr("aiReports.users.unknownUser")}
          </strong>
          <span className="block text-xs text-ink-muted">{row.email}</span>
        </span>
      ),
    },
    {
      key: "role",
      label: tr("aiReports.users.role"),
      render: (row) => tr(`aiReports.roles.${row.role}`),
    },
    {
      key: "operations",
      label: tr("aiReports.columns.operations"),
      align: "right",
      render: (row) => formatNumber(row.operations),
    },
    {
      key: "failed",
      label: tr("aiReports.users.failed"),
      align: "right",
      render: (row) => formatNumber(row.failed),
    },
    {
      key: "tokens",
      label: tr("aiReports.columns.tokens"),
      align: "right",
      render: (row) => formatCompact(row.tokens),
    },
    {
      key: "lastUsedAt",
      label: tr("aiReports.columns.lastUsed"),
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs">
          {formatDateTime(row.lastUsedAt, "HH:mm - DD/MM/YYYY")}
        </span>
      ),
    },
  ];

  return (
    <Section
      title={tr("aiReports.users.title")}
      description={tr("aiReports.users.description")}
      actions={
        systemOperations !== null ? (
          <span className="text-xs font-semibold text-ink-muted">
            {tr("aiReports.users.background", {
              value: formatNumber(systemOperations),
            })}
          </span>
        ) : undefined
      }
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
            emptyTitle={tr("aiReports.users.empty")}
            emptyText={tr("aiReports.users.emptyDescription")}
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

function FeatureSummaryLine({ report }: { report: AiFeatureReport }) {
  const tr = useLooseT();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-muted">
      <span className="font-semibold text-ink">
        {tr(`aiReports.provider.${report.provider}`)}
      </span>
      {report.models.length > 0 ? (
        <span className="font-mono">{report.models.join(" · ")}</span>
      ) : null}
      <span>
        {report.configured
          ? tr("aiReports.configured")
          : tr("aiReports.notConfigured")}
      </span>
      <AiFeatureStatusBadge status={report.status} />
      <span>
        {report.recent.failed > 0 && report.recent.lastFailedAt
          ? tr("aiReports.recent.summaryFailed", {
              failed: report.recent.failed,
              operations: report.recent.operations,
              date: formatDateTime(
                report.recent.lastFailedAt,
                "HH:mm - DD/MM/YYYY",
              ),
            })
          : tr("aiReports.recent.summaryClean")}
      </span>
      <span>
        {report.lastUsedAt
          ? tr("aiReports.lastUsedAt", {
              date: formatDateTime(report.lastUsedAt, "HH:mm - DD/MM/YYYY"),
            })
          : tr("aiReports.neverUsed")}
      </span>
    </div>
  );
}

function ReportBody({ report }: { report: AiFeatureReport }) {
  const tr = useLooseT();
  const scope = `${report.feature}:${report.days}`;
  const [selection, setSelection] = useState<{
    scope: string;
    day: string;
  } | null>(null);
  const selectedDay = selection?.scope === scope ? selection.day : null;
  const kpis = buildAiUsageKpis(report.totals, report.previous, tr);
  return (
    <>
      <FeatureSummaryLine report={report} />
      <p className="mb-4 mt-0 text-xs text-ink-muted">
        {tr("aiReports.periodSummary", { days: report.days })}{" "}
        <strong className="font-semibold text-ink">
          {report.metricsSince
            ? tr("aiReports.dataSince", {
                date: formatDate(report.metricsSince),
              })
            : tr("aiReports.dataNone")}
        </strong>
      </p>
      <div
        className="mb-6 grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1"
        role="list"
      >
        {kpis.map((kpi) => (
          <KpiTile key={kpi.key} kpi={kpi} />
        ))}
      </div>

      <Section
        title={tr("aiReports.trend.title")}
        description={tr("aiReports.trend.description")}
      >
        <AiUsageTrendChart
          daily={report.daily}
          errors={{
            codes: report.errors.map((e) => e.errorCode),
            days: report.errorDays,
          }}
          selectedDay={selectedDay}
          onSelectDay={(day) => setSelection({ scope, day })}
        />
      </Section>

      <Section
        title={tr("aiReports.models.title")}
        description={tr("aiReports.models.description")}
      >
        <ModelTable rows={report.byModel} />
      </Section>

      <AiErrorBreakdown
        report={report}
        selectedDay={selectedDay}
        onClearDay={() => setSelection(null)}
      />
    </>
  );
}

function FeatureReport({ feature }: { feature: AiFeature }) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  const list = useUrlListState(FILTER_PARSERS, FILTER_DEFAULTS);
  const days = Number(list.filters.days);
  const report = useQuery({
    queryKey: aiReportKeys.feature(feature, days),
    queryFn: ({ signal }) => aiReportsApi.getFeature(feature, days, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <Link
        to={AI_REPORTS_PATH}
        className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-brand-700"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {t("aiReports.backToOverview")}
      </Link>
      <PageHeader
        eyebrow={t("aiReports.eyebrow")}
        title={tr(`aiReports.features.${feature}.name`)}
        description={tr(`aiReports.features.${feature}.description`)}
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
          <ReportBody report={report.data} />
        </div>
      )}

      {report.isSuccess ? (
        <UsersSection
          feature={feature}
          days={days}
          pageNumber={list.pageNumber}
          pageSize={list.pageSize}
          systemOperations={report.data.systemOperations}
          onPageChange={list.setPageNumber}
          onPageSizeChange={list.setPageSize}
        />
      ) : null}
    </>
  );
}

/** Generic Admin report of one AI feature (every feature except the academic assistant, which has its own page). */
export default function AdminAiFeatureReportPage() {
  const { t } = useTranslation("admin");
  const { feature: slug } = useParams();
  const feature = featureFromSlug(slug);
  if (!feature)
    return (
      <UnavailableState
        title={t("aiReports.notFound.title")}
        description={t("aiReports.notFound.description")}
      />
    );
  return <FeatureReport feature={feature} />;
}
