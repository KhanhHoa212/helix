import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Archive, Download } from "lucide-react";
import {
  Badge,
  DataTable,
  Section,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { auditApi } from "@/features/admin/api/auditApi";
import type {
  AuditArchiveStatus,
  AuditLogArchive,
} from "@/features/admin/types";
import { useTranslation } from "@/shared/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { pageCount, pageItems } from "@/shared/hooks/useApiResource";
import { formatDateTime } from "@/shared/utils/date";
import { toast } from "@/shared/utils/toast";

const STATUS_TONES = {
  Exporting: "info",
  Deleting: "info",
  Completed: "success",
  Failed: "danger",
} as const satisfies Record<AuditArchiveStatus, string>;

/** "2026-08" -> "08/2026". */
function formatPeriod(period: string) {
  const [year, month] = period.split("-");
  return year && month ? `${month}/${year}` : period;
}

function formatSize(bytes: number | null, locale: string) {
  if (bytes === null) return "—";
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return bytes >= 1024 * 1024
    ? `${format.format(bytes / (1024 * 1024))} MB`
    : `${format.format(bytes / 1024)} KB`;
}

/** Months already moved out of the log table to private storage; Admin can download each one. */
export default function AuditArchivePanel() {
  const { t, i18n } = useTranslation("admin");
  const locale = i18n.language.startsWith("vi") ? "vi-VN" : "en-GB";
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const query = useQuery({
    queryKey: ["admin-audit-archives", pageNumber, pageSize],
    queryFn: ({ signal }) =>
      auditApi.listArchives({ pageNumber, pageSize }, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const download = async (row: AuditLogArchive) => {
    setDownloadingId(row.id);
    try {
      const { url } = await auditApi.archiveDownloadUrl(row.id);
      window.location.assign(url);
    } catch (error) {
      toast.error(
        normalizeApiError(error).message || t("audit.archive.downloadFailed"),
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const columns: DataTableColumn<AuditLogArchive>[] = [
    {
      key: "period",
      label: t("audit.archive.colMonth"),
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-ink">
          {formatPeriod(row.period)}
        </span>
      ),
    },
    {
      key: "rowCount",
      label: t("audit.archive.colEntries"),
      render: (row) => (
        <span className="text-xs text-ink">
          {row.rowCount === null ? "—" : row.rowCount.toLocaleString(locale)}
        </span>
      ),
    },
    {
      key: "byteSize",
      label: t("audit.archive.colSize"),
      render: (row) => (
        <span className="text-xs text-ink">
          {formatSize(row.byteSize, locale)}
        </span>
      ),
    },
    {
      key: "completedAt",
      label: t("audit.archive.colArchivedOn"),
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs text-ink-muted">
          {row.completedAt
            ? formatDateTime(row.completedAt, "HH:mm - DD/MM/YYYY")
            : "—"}
        </span>
      ),
    },
    {
      key: "status",
      label: t("audit.archive.colStatus"),
      render: (row) => (
        <Badge tone={STATUS_TONES[row.status] ?? "neutral"}>
          {t(`audit.archive.status.${row.status}`, {
            defaultValue: row.status,
          })}
        </Badge>
      ),
    },
    {
      key: "download",
      label: t("audit.archive.colDownload"),
      render: (row) =>
        row.status === "Completed" ? (
          <button
            type="button"
            disabled={downloadingId !== null}
            onClick={() => void download(row)}
            title={t("audit.archive.downloadTitle", {
              period: formatPeriod(row.period),
            })}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-2 hover:text-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("audit.archive.download")}</span>
          </button>
        ) : null,
    },
  ];

  return (
    <Section className="mt-6 overflow-hidden rounded-xl border border-line shadow-sm">
      <div className="border-b border-line bg-surface-2 p-4">
        <h2 className="inline-flex items-center gap-2 text-base font-extrabold text-ink">
          <Archive className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          <span>{t("audit.archive.title")}</span>
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          {t("audit.archive.description")}
        </p>
      </div>
      {query.isPending ? (
        <div className="p-6">
          <SkeletonState />
        </div>
      ) : query.error ? (
        <div className="p-6">
          <ErrorState
            error={query.error as { message?: string } | null}
            onRetry={() => void query.refetch()}
          />
        </div>
      ) : (
        <div>
          <DataTable
            columns={columns}
            rows={pageItems(query.data)}
            emptyTitle={t("audit.archive.emptyTitle")}
            emptyText={t("audit.archive.emptyDesc")}
          />
          <div className="border-t border-line p-4">
            <Pagination
              page={pageNumber}
              totalPages={pageCount(query.data)}
              totalCount={query.data?.totalCount}
              pageSize={pageSize}
              disabled={query.isFetching}
              onChange={setPageNumber}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPageNumber(1);
              }}
            />
          </div>
        </div>
      )}
    </Section>
  );
}
