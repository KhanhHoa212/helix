import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  Button,
  DataTable,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { useAuditLogs } from "@/features/admin/hooks/useAuditLogs";
import {
  formatAuditAction,
  formatAuditActor,
  formatAuditIp,
  splitAuditDetails,
} from "@/features/admin/utils/auditDisplay";
import { AUDIT_ACTIONS } from "@/features/admin/types";
import type { AuditLog, AuditLogParams } from "@/features/admin/types";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { pageCount, pageItems } from "@/shared/hooks/useApiResource";
import { formatDateTime } from "@/shared/utils/date";

type DatePreset = "all" | "today" | "7days" | "month";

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
  interface AuditFilters {
    action: string;
    entityType: string;
    searchTerm: string;
    datePreset: DatePreset;
    pageNumber: number;
    pageSize: number;
  }
  const [filters, setFilters] = useState<AuditFilters>({
    action: "",
    entityType: "",
    searchTerm: "",
    datePreset: "all",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const request = useMemo(
    () => ({
      action: filters.action || undefined,
      entityType: filters.entityType || undefined,
      searchTerm: filters.searchTerm.trim() || undefined,
      ...dateRange(filters.datePreset),
      pageNumber: filters.pageNumber,
      pageSize: filters.pageSize,
    }),
    [filters],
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
  const columns: DataTableColumn<AuditLog>[] = [
    {
      key: "createdAt",
      label: "Time",
      render: (row) => formatDateTime(row.createdAt),
    },
    {
      key: "action",
      label: "Action",
      render: (row) => (
        <StatusBadge status={formatAuditAction(row.action)} />
      ),
    },
    {
      key: "entity",
      label: "Target",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>
            {row.entityName || row.entityEmail || "Unknown target"}
          </strong>
          <small>
            {row.actorEmail ||
              (row.actorUserId
                ? `User #${row.actorUserId}`
                : "Automated action")}
          </small>
        </div>
      ),
    },
    {
      key: "actor",
      label: "Actor",
      render: (row) => (
        <strong className="text-[13px] text-ink">
          {formatAuditActor(row.actorName, row.actorUserId)}
        </strong>
      ),
    },
    {
      key: "details",
      label: "Details",
      render: (row) => (
        <div className="grid max-w-[420px] gap-1">
          {splitAuditDetails(row.details).map((line, index) => (
            <span key={index} className="block">
              {line}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "ipAddress",
      label: "IP address",
      render: (row) => formatAuditIp(row.ipAddress),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        title="Audit trail"
        description="Review the read-only history of account administration actions."
        actions={
          <Button
            variant="secondary"
            size="lg"
            icon={RotateCcw}
            onClick={() => void auditQuery.refetch()}
            disabled={auditQuery.isPending}
          >
            Refresh
          </Button>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <SearchField
            value={filters.searchTerm}
            onChange={(value) => setFilter("searchTerm", value)}
            placeholder="Search by name or email…"
          />
          <select
            className={filterControlClassName}
            aria-label="Filter audit records by action"
            value={filters.action}
            onChange={(event) => setFilter("action", event.target.value)}
          >
            <option value="">All actions</option>
            {AUDIT_ACTIONS.map((action) => (
              <option value={action} key={action}>
                {formatAuditAction(action)}
              </option>
            ))}
          </select>
          <select
            className={filterControlClassName}
            aria-label="Filter audit records by entity type"
            value={filters.entityType}
            onChange={(event) => setFilter("entityType", event.target.value)}
          >
            <option value="">All entities</option>
            <option value="User">Account</option>
          </select>
          <select
            className={filterControlClassName}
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
        {auditQuery.isPending ? (
          <SkeletonState />
        ) : auditQuery.error ? (
          <ErrorState
            error={auditQuery.error as { message?: string } | null}
            onRetry={() => void auditQuery.refetch()}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(auditQuery.data)}
              emptyTitle="No audit records found"
              emptyText="Try widening the date range or clearing the filters."
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(auditQuery.data)}
              totalCount={auditQuery.data?.totalCount}
              pageSize={filters.pageSize}
              disabled={auditQuery.isFetching}
              onChange={(pageNumber) => setFilter("pageNumber", pageNumber)}
              onPageSizeChange={(pageSize) => setFilter("pageSize", pageSize)}
            />
          </>
        )}
      </Section>
    </>
  );
}
