import { X } from "lucide-react";
import { DataTable, Section, type DataTableColumn } from "@/components/ui";
import type {
  AiFeatureReport,
  AiUsageErrorModelRow,
  AiUsageErrorRow,
} from "@/features/admin/types/aiReports";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { errorCodeLabel } from "./errorCodes";
import type { LooseT } from "./reportShared";

type CodeRow = AiUsageErrorRow & { label: string };

/** Failures of one feature by error code and by model, for the whole period or for the selected day. */
export default function AiErrorBreakdown({
  report,
  selectedDay,
  onClearDay,
}: {
  report: AiFeatureReport;
  selectedDay: string | null;
  onClearDay: () => void;
}) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;

  const day = selectedDay
    ? report.errorDays.find((item) => item.date === selectedDay)
    : undefined;
  const byCode = selectedDay ? (day?.byCode ?? []) : report.errors;
  const byModel = selectedDay ? (day?.byModel ?? []) : report.errorsByModel;
  const total = selectedDay
    ? (report.daily.find((item) => item.date === selectedDay)?.failed ?? 0)
    : report.totals.failed;
  const share = (count: number) =>
    total > 0 ? formatPercent(count / total) : tr("aiReports.stats.noValue");
  const unknown = tr("aiReports.models.unknown");

  const codeRows: CodeRow[] = byCode.map((row) => ({
    ...row,
    label: errorCodeLabel(row.errorCode, tr),
  }));
  const codeColumns: DataTableColumn<CodeRow>[] = [
    { key: "label", label: tr("aiReports.errors.label") },
    {
      key: "errorCode",
      label: tr("aiReports.errors.code"),
      render: (row) => (
        <span className="font-mono text-xs">{row.errorCode}</span>
      ),
    },
    {
      key: "count",
      label: tr("aiReports.errors.count"),
      align: "right",
      render: (row) => formatNumber(row.count),
    },
    {
      key: "share",
      label: tr("aiReports.errors.share"),
      align: "right",
      render: (row) => share(row.count),
    },
    {
      key: "lastOccurredAt",
      label: tr("aiReports.errors.lastSeen"),
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs">
          {formatDateTime(row.lastOccurredAt, "HH:mm - DD/MM/YYYY")}
        </span>
      ),
    },
    {
      key: "topModel",
      label: tr("aiReports.errors.topModel"),
      render: (row) => (
        <span className="font-mono text-xs">{row.topModel ?? unknown}</span>
      ),
    },
  ];
  const modelColumns: DataTableColumn<AiUsageErrorModelRow>[] = [
    {
      key: "model",
      label: tr("aiReports.models.model"),
      render: (row) => (
        <span className="font-mono text-xs">{row.model ?? unknown}</span>
      ),
    },
    {
      key: "count",
      label: tr("aiReports.errors.count"),
      align: "right",
      render: (row) => formatNumber(row.count),
    },
    {
      key: "share",
      label: tr("aiReports.errors.share"),
      align: "right",
      render: (row) => share(row.count),
    },
  ];
  const emptyTitle = tr("aiReports.errors.empty");
  const emptyText = selectedDay
    ? tr("aiReports.errors.emptyDay")
    : tr("aiReports.errors.emptyDescription");

  return (
    <Section
      title={tr("aiReports.errors.title")}
      description={
        selectedDay
          ? tr("aiReports.errors.dayScope", { date: formatDate(selectedDay) })
          : tr("aiReports.errors.periodScope")
      }
      actions={
        selectedDay ? (
          <button
            type="button"
            onClick={onClearDay}
            aria-label={tr("aiReports.errors.clearDay")}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line bg-surface-muted px-3 text-xs font-semibold text-ink hover:bg-brand-50"
          >
            {formatDate(selectedDay)}
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : undefined
      }
    >
      <h3 className="m-0 px-5 pb-2 pt-4 text-xs font-bold text-ink">
        {tr("aiReports.errors.byCode")}
      </h3>
      <DataTable
        columns={codeColumns}
        rows={codeRows}
        rowKey="errorCode"
        emptyTitle={emptyTitle}
        emptyText={emptyText}
      />
      <h3 className="m-0 px-5 pb-2 pt-5 text-xs font-bold text-ink">
        {tr("aiReports.errors.byModel")}
      </h3>
      <DataTable
        columns={modelColumns}
        rows={byModel}
        rowKey="model"
        emptyTitle={emptyTitle}
        emptyText={emptyText}
      />
    </Section>
  );
}
