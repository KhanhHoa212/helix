import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import {
  DataTable,
  Section,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { useAuditLogs } from "@/features/admin/hooks/useAuditLogs";
import {
  AuditActionBadge,
  AuditDetailsModal,
  AuditFormattedDetails,
  auditApi,
} from "@/features/admin";
import {
  formatAuditAction,
  formatAuditEntity,
  formatAuditIp,
} from "@/features/admin/utils/auditDisplay";
import { AUDIT_ACTION_GROUPS } from "@/features/admin/types";
import type {
  AuditLog,
  AuditLogParams,
  ExportFileFormat,
} from "@/features/admin/types";
import { normalizeApiError } from "@/shared/api/apiError";
import type { FeedbackMessage } from "@/shared/types/api";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { pageCount, pageItems } from "@/shared/hooks/useApiResource";
import { formatDateTime } from "@/shared/utils/date";

type DatePreset = "all" | "today" | "7days" | "month";

const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  all: "All time",
  today: "Today",
  "7days": "Last 7 days",
  month: "This month",
};

interface AuditFilters {
  action: string;
  entityType: string;
  searchTerm: string;
  datePreset: DatePreset;
  pageNumber: number;
  pageSize: number;
}

function dateRange(preset: DatePreset): Pick<AuditLogParams, "from" | "to"> {
  if (preset === "all") return {};
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (preset === "7days") start.setDate(start.getDate() - 6);
  if (preset === "month") start.setDate(1);
  return { from: start.toISOString(), to: end.toISOString() };
}

export default function AuditLogPage() {
  const [filters, setFilters] = useState<AuditFilters>({
    action: "",
    entityType: "",
    searchTerm: "",
    datePreset: "all",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });

  const debouncedSearchTerm = useDebounce(filters.searchTerm, 300);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportPercent, setExportPercent] = useState<number | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const close = (event: MouseEvent) => {
      if (!exportMenuRef.current?.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [exportMenuOpen]);

  const request = useMemo(
    () => ({
      action: filters.action || undefined,
      entityType: filters.entityType || undefined,
      searchTerm: debouncedSearchTerm.trim() || undefined,
      ...dateRange(filters.datePreset),
      pageNumber: filters.pageNumber,
      pageSize: filters.pageSize,
    }),
    [filters, debouncedSearchTerm],
  );

  const auditQuery = useAuditLogs(request);

  const setFilter = <K extends keyof AuditFilters>(
    key: K,
    value: AuditFilters[K],
  ) =>
    setFilters((current) => ({
      ...current,
      [key]: value,
      pageNumber: key === "pageNumber" ? Number(value) : 1,
    }));

  const resetFilters = () => {
    setFilters((current) => ({
      ...current,
      action: "",
      entityType: "",
      searchTerm: "",
      datePreset: "all",
      pageNumber: 1,
    }));
  };

  const hasActiveFilters = Boolean(
    filters.action ||
      filters.entityType ||
      filters.searchTerm ||
      filters.datePreset !== "all",
  );

  const rawRows = pageItems(auditQuery.data);

  const handleExport = async (format: ExportFileFormat) => {
    setExportMenuOpen(false);
    const total = auditQuery.data?.totalCount ?? 0;
    if (total === 0) {
      setNotice({
        tone: "info",
        text: "No audit records match the current filters. Nothing to export.",
      });
      return;
    }
    try {
      setIsExporting(true);
      setExportPercent(null);
      setNotice(null);
      const { blob, fileName } = await auditApi.exportAuditLogs(
        {
          action: request.action,
          entityType: request.entityType,
          searchTerm: request.searchTerm,
          from: request.from,
          to: request.to,
          format,
        },
        { onDownloadProgress: (percent) => setExportPercent(percent) },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice({
        tone: "success",
        text: `Exported ${total} audit records to ${fileName}.`,
      });
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setIsExporting(false);
      setExportPercent(null);
    }
  };

  const columns: DataTableColumn<AuditLog>[] = [
    {
      key: "createdAt",
      label: "Time",
      render: (row) => (
        <span className="text-xs font-mono font-medium text-ink whitespace-nowrap">
          {formatDateTime(row.createdAt, "HH:mm - DD/MM/YYYY")}
        </span>
      ),
    },
    {
      key: "action",
      label: "Action",
      render: (row) => <AuditActionBadge action={row.action} />,
    },
    {
      key: "entity",
      label: "Target",
      render: (row) => {
        if (row.action === "User.BulkImported") {
          return (
            <div className="grid min-w-0 gap-0.5 max-w-[200px]">
              <strong className="text-xs font-bold text-ink truncate">
                Bulk Student Import
              </strong>
              <small className="text-[11px] text-ink-subtle truncate font-mono">
                {row.entityId || "Excel Import"}
              </small>
            </div>
          );
        }
        if (
          row.entityType === "AuditExport" ||
          row.action === "Audit.Exported"
        ) {
          return (
            <div className="grid min-w-0 gap-0.5 max-w-[200px]">
              <strong className="text-xs font-bold text-ink truncate">
                Audit Trail Report
              </strong>
              <small className="text-[11px] text-ink-subtle truncate font-mono">
                {row.entityId || "Export File"}
              </small>
            </div>
          );
        }
        return (
          <div className="grid min-w-0 gap-0.5 max-w-[200px]">
            <strong className="text-xs font-bold text-ink truncate">
              {row.entityName ||
                row.entityEmail ||
                formatAuditEntity(row.entityType, row.entityId)}
            </strong>
            {row.entityEmail && row.entityName ? (
              <small className="text-[11px] text-ink-subtle truncate">
                {row.entityEmail}
              </small>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "actor",
      label: "Operator",
      render: (row) => (
        <div className="grid min-w-0 gap-0.5 max-w-[200px]">
          <strong className="text-xs font-bold text-ink truncate">
            {row.actorName || "System"}
          </strong>
          <small className="text-[11px] text-ink-subtle truncate">
            {row.actorEmail ||
              (row.actorUserId
                ? `User #${row.actorUserId}`
                : "Automated action")}
          </small>
        </div>
      ),
    },
    {
      key: "details",
      label: "Modifications",
      render: (row) => (
        <div className="max-w-[340px]">
          <AuditFormattedDetails
            details={row.details}
            compact={true}
            maxLines={1}
          />
        </div>
      ),
    },
    {
      key: "ipAddress",
      label: "Source IP",
      render: (row) => (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-medium text-slate-700 bg-slate-100 border border-slate-200 whitespace-nowrap">
          <Globe className="w-3 h-3 text-slate-500 shrink-0" />
          <span>{formatAuditIp(row.ipAddress)}</span>
        </span>
      ),
    },
    {
      key: "actions",
      label: "Inspect",
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedLog(row);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-brand-700 hover:text-brand-900 bg-brand-50 hover:bg-brand-100/70 border border-brand-200 transition-colors"
          title="Inspect complete event details"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>View</span>
        </button>
      ),
    },
  ];

  return (
    <>
      {/* Page Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand-700 bg-brand-50 px-2.5 py-1 rounded-full mb-2 border border-brand-100">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-600" />
            <span>System Administration · Audit Trail</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-ink">
            Security & System Audit Trail
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-2xl">
            Immutable, read-only record of security operations, role changes,
            and administrative actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 sm:pt-0">
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((open) => !open)}
              disabled={isExporting || !rawRows.length}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              className={cn(
                "group inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-semibold transition-all duration-150 shadow-xs",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2",
                isExporting
                  ? "bg-brand-50 border border-brand-200 text-brand-700 cursor-wait"
                  : !rawRows.length
                    ? "bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                    : "bg-brand-700 hover:bg-brand-800 active:bg-brand-900 border border-brand-800/90 text-white hover:shadow active:translate-y-px",
              )}
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-brand-600 shrink-0" />
                  <span>
                    {exportPercent !== null
                      ? `Exporting… ${exportPercent}%`
                      : "Exporting…"}
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5" />
                  <span>Export</span>
                  <ChevronDown
                    size={15}
                    className={cn(
                      "shrink-0 opacity-80 transition-transform duration-200",
                      exportMenuOpen && "rotate-180",
                    )}
                  />
                </>
              )}
            </button>

            {exportMenuOpen && !isExporting ? (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-2 shadow-xl ring-1 ring-black/5 animate-in fade-in-0 zoom-in-95 duration-150 divide-y divide-slate-100"
              >
                {/* Header Summary */}
                <div className="px-3 py-2 pb-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Report Scope
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-100">
                      {(auditQuery.data?.totalCount ?? 0).toLocaleString()}{" "}
                      records
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">
                    {[
                      filters.action
                        ? formatAuditAction(filters.action)
                        : "All actions",
                      filters.entityType ? "Account" : "All entities",
                      filters.searchTerm.trim()
                        ? `"${filters.searchTerm.trim()}"`
                        : null,
                      DATE_PRESET_LABELS[filters.datePreset],
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>

                {/* Options List */}
                <div className="py-1.5 space-y-1">
                  {/* Excel (.xlsx) */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExport("xlsx")}
                    className="group flex w-full items-start gap-3 rounded-lg p-2.5 text-left transition-all hover:bg-emerald-50/70 border border-transparent hover:border-emerald-200/80 active:bg-emerald-100/60"
                  >
                    <div className="w-9 h-9 rounded-lg bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200 group-hover:bg-emerald-600 group-hover:text-white transition-colors shadow-xs">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <strong className="text-sm font-semibold text-slate-800 group-hover:text-emerald-950">
                          Excel (.xlsx)
                        </strong>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Recommended
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                        Full styling, auto-filters & frozen header row
                      </p>
                    </div>
                  </button>

                  {/* CSV (.csv) */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExport("csv")}
                    className="group flex w-full items-start gap-3 rounded-lg p-2.5 text-left transition-all hover:bg-blue-50/70 border border-transparent hover:border-blue-200/80 active:bg-blue-100/60"
                  >
                    <div className="w-9 h-9 rounded-lg bg-blue-100/80 text-blue-700 flex items-center justify-center shrink-0 border border-blue-200 group-hover:bg-blue-600 group-hover:text-white transition-colors shadow-xs">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <strong className="text-sm font-semibold text-slate-800 group-hover:text-blue-950">
                          CSV (.csv)
                        </strong>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                          Raw Data
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                        UTF-8 BOM encoding for full multilingual support
                      </p>
                    </div>
                  </button>
                </div>

                {/* Footer Note */}
                <div className="px-3 py-2 bg-slate-50/80 text-[11px] text-slate-400 flex items-center gap-1.5 rounded-b-lg">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>
                    Exports are immutably logged for compliance (BR-42)
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => void auditQuery.refetch()}
            disabled={auditQuery.isPending}
            className={cn(
              "inline-flex items-center gap-2 h-10 px-3.5 rounded-lg text-sm font-semibold transition-all duration-150 shadow-xs",
              "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
            title="Refresh log entries"
          >
            <RotateCcw
              className={cn(
                "w-4 h-4 text-slate-500 transition-transform",
                auditQuery.isFetching && "animate-spin",
              )}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Main Section */}
      <Section className="overflow-hidden border border-line shadow-sm rounded-xl">
        {/* Filter Controls Toolbar */}
        <div className="p-4 border-b border-line bg-surface-2">
          <div className="flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
            {/* Search Input with Icon */}
            <div className="relative min-w-[240px] flex-1 max-sm:w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
              <input
                type="text"
                value={filters.searchTerm}
                onChange={(e) => setFilter("searchTerm", e.target.value)}
                placeholder="Search by operator or target name, email…"
                className="min-h-11 w-full rounded-lg border border-line-dark bg-white pl-9 pr-8 py-2 text-xs font-medium text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/10 transition-colors"
              />
              {filters.searchTerm ? (
                <button
                  type="button"
                  onClick={() => setFilter("searchTerm", "")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate-100 text-ink-subtle hover:text-ink"
                  aria-label="Clear search query"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>

            {/* Action Select */}
            <select
              className={`${filterControlClassName} rounded-lg text-xs font-semibold`}
              aria-label="Filter audit records by action"
              value={filters.action}
              onChange={(event) => setFilter("action", event.target.value)}
            >
              <option value="">All actions</option>
              {AUDIT_ACTION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.actions.map((action) => (
                    <option value={action} key={action}>
                      {formatAuditAction(action)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {/* Entity Select */}
            <select
              className={`${filterControlClassName} rounded-lg text-xs font-semibold`}
              aria-label="Filter audit records by entity type"
              value={filters.entityType}
              onChange={(event) => setFilter("entityType", event.target.value)}
            >
              <option value="">All entities</option>
              <option value="User">Account (User)</option>
              <option value="Class">Class</option>
              <option value="Course">Course</option>
              <option value="Attendance">Attendance</option>
              <option value="ImportBatch">Import batch</option>
              <option value="Session">Session</option>
              <option value="AuditExport">Audit report</option>
            </select>

            {/* Date Preset */}
            <select
              className={`${filterControlClassName} rounded-lg text-xs font-semibold`}
              aria-label="Filter audit records by date"
              value={filters.datePreset}
              onChange={(event) =>
                setFilter("datePreset", event.target.value as DatePreset)
              }
            >
              <option value="all">All dates</option>
              <option value="today">Today</option>
              <option value="7days">Last 7 days</option>
              <option value="month">This month</option>
            </select>
          </div>

          {/* Active Filter Chips */}
          {hasActiveFilters ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-line/60">
              <span className="text-[11px] font-bold text-ink-subtle uppercase tracking-wider">
                Active filters:
              </span>
              {filters.searchTerm ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-800 border border-brand-200">
                  Search: "{filters.searchTerm}"
                  <button
                    type="button"
                    onClick={() => setFilter("searchTerm", "")}
                    className="p-0.5 hover:text-brand-950"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ) : null}

              {filters.action ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-800 border border-purple-200">
                  Action: {formatAuditAction(filters.action)}
                  <button
                    type="button"
                    onClick={() => setFilter("action", "")}
                    className="p-0.5 hover:text-purple-950"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ) : null}

              {filters.entityType ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                  Entity: {formatAuditEntity(filters.entityType, null)}
                  <button
                    type="button"
                    onClick={() => setFilter("entityType", "")}
                    className="p-0.5 hover:text-blue-950"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ) : null}

              {filters.datePreset !== "all" ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  Date: {DATE_PRESET_LABELS[filters.datePreset]}
                  <button
                    type="button"
                    onClick={() => setFilter("datePreset", "all")}
                    className="p-0.5 hover:text-amber-950"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ) : null}

              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-bold text-red-600 hover:text-red-700 underline ml-1"
              >
                Reset all
              </button>
            </div>
          ) : null}
        </div>

        {/* Table Content */}
        {auditQuery.isPending ? (
          <div className="p-6">
            <SkeletonState />
          </div>
        ) : auditQuery.error ? (
          <div className="p-6">
            <ErrorState
              error={auditQuery.error as { message?: string } | null}
              onRetry={() => void auditQuery.refetch()}
            />
          </div>
        ) : (
          <div>
            <DataTable
              columns={columns}
              rows={rawRows}
              emptyTitle="No audit records found"
              emptyText={
                hasActiveFilters
                  ? "Try broadening your search term or clearing active filters."
                  : "Audit events will automatically appear here as administrative actions take place."
              }
            />
            <div className="p-4 border-t border-line">
              <Pagination
                page={filters.pageNumber}
                totalPages={pageCount(auditQuery.data)}
                totalCount={auditQuery.data?.totalCount}
                pageSize={filters.pageSize}
                disabled={auditQuery.isFetching}
                onChange={(pageNumber) => setFilter("pageNumber", pageNumber)}
                onPageSizeChange={(pageSize) => setFilter("pageSize", pageSize)}
              />
            </div>
          </div>
        )}
      </Section>

      {/* Audit Detail Modal */}
      <AuditDetailsModal
        log={selectedLog}
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
      />
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
