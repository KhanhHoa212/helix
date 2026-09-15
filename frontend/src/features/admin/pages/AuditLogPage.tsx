import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  Button,
  DataTable,
  PageHeader,
  Section,
  StatusBadge,
  fieldControlClassName,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { auditApi } from "@/features/admin/api/auditApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { AuditLog, AuditLogParams } from "@/features/admin/types";

const actions = [
  "User.Created",
  "User.Updated",
  "User.RoleChanged",
  "User.StatusChanged",
] as const;
const actionLabels: Record<string, string> = {
  "User.Created": "Account created",
  "User.Updated": "Account updated",
  "User.RoleChanged": "Role changed",
  "User.StatusChanged": "Status changed",
};

function formatDateTime(value?: string | null): string {
  if (!value) return "Unknown";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Unknown"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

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
    actorUserId: string;
    datePreset: DatePreset;
    pageNumber: number;
    pageSize: number;
  }
  const [filters, setFilters] = useState<AuditFilters>({
    action: "",
    actorUserId: "",
    datePreset: "all",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const parsedActorId = Number(filters.actorUserId);
  const actorInvalid =
    filters.actorUserId.trim() !== "" &&
    (!Number.isInteger(parsedActorId) || parsedActorId <= 0);
  const request = useMemo(
    () => ({
      action: filters.action,
      actorUserId:
        actorInvalid || !filters.actorUserId ? undefined : parsedActorId,
      ...dateRange(filters.datePreset),
      pageNumber: filters.pageNumber,
      pageSize: filters.pageSize,
    }),
    [actorInvalid, filters, parsedActorId],
  );
  const resource = useApiResource(
    (signal) => auditApi.list(request, { signal }),
    [
      request.action,
      request.actorUserId,
      request.from,
      request.to,
      request.pageNumber,
      request.pageSize,
    ],
  );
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
        <StatusBadge
          status={actionLabels[row.action] || row.action || "Unknown"}
        />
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
            {row.entityType || "Entity"}
            {row.entityId ? ` #${row.entityId}` : ""}
          </small>
        </div>
      ),
    },
    {
      key: "actor",
      label: "Actor",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>{row.actorName || "System"}</strong>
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
      key: "details",
      label: "Details",
      render: (row) => row.details || "—",
    },
    {
      key: "ipAddress",
      label: "IP address",
      render: (row) => row.ipAddress || "—",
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
            variant="ghost"
            icon={RotateCcw}
            onClick={resource.reload}
            disabled={resource.loading}
          >
            Refresh
          </Button>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <select
            className={filterControlClassName}
            aria-label="Filter audit records by action"
            value={filters.action}
            onChange={(event) => setFilter("action", event.target.value)}
          >
            <option value="">All actions</option>
            {actions.map((action) => (
              <option value={action} key={action}>
                {actionLabels[action]}
              </option>
            ))}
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
          <label className="grid min-w-40 gap-1.5">
            <span>Actor user ID</span>
            <input
              className={fieldControlClassName}
              inputMode="numeric"
              value={filters.actorUserId}
              aria-invalid={actorInvalid}
              onChange={(event) => setFilter("actorUserId", event.target.value)}
              placeholder="Optional"
            />
            {actorInvalid ? (
              <small>Enter a positive whole number.</small>
            ) : null}
          </label>
          <select
            className={filterControlClassName}
            aria-label="Audit records per page"
            value={filters.pageSize}
            onChange={(event) =>
              setFilter("pageSize", Number(event.target.value))
            }
          >
            {[10, 20, 50, 100].map((size) => (
              <option value={size} key={size}>
                {size} per page
              </option>
            ))}
          </select>
        </div>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(resource.data)}
              emptyTitle="No audit records found"
              emptyText="Try widening the date range or clearing the filters."
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={filters.pageSize}
              disabled={resource.loading}
              onChange={(pageNumber) => setFilter("pageNumber", pageNumber)}
              onPageSizeChange={(pageSize) => setFilter("pageSize", pageSize)}
            />
          </>
        )}
      </Section>
    </>
  );
}
