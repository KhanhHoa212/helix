import { DataTable, type DataTableColumn } from "@/components/ui";
import type { AiOverviewModelRow } from "@/features/admin/types/aiReports";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { formatCompact, type LooseT } from "./reportShared";

const VISIBLE_FEATURES = 3;

/** One row per model across every AI task in the period. */
export default function AiOverviewModelTable({
  rows,
}: {
  rows: AiOverviewModelRow[];
}) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  const empty = tr("aiReports.stats.noValue");
  const columns: DataTableColumn<AiOverviewModelRow>[] = [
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
      key: "features",
      label: tr("aiReports.models.features"),
      render: (row) => {
        const names = row.features.map((feature) =>
          tr(`aiReports.features.${feature}.name`),
        );
        const extra = names.length - VISIBLE_FEATURES;
        return (
          <span className="text-xs" title={names.join(", ")}>
            {names.slice(0, VISIBLE_FEATURES).join(", ")}
            {extra > 0 ? (
              <span className="text-ink-muted">
                {" "}
                {tr("aiReports.models.moreFeatures", { count: extra })}
              </span>
            ) : null}
          </span>
        );
      },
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
      render: (row) =>
        row.averageLatencySeconds === null
          ? empty
          : tr("aiReports.stats.seconds", {
              value: formatNumber(row.averageLatencySeconds, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }),
            }),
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
