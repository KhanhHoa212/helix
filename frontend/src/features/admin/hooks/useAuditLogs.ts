import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { auditApi } from "../api/auditApi";
import type { AuditAction, GetAuditLogsParams } from "../types";

export const ADMIN_AUDIT_LOGS_QUERY_KEY = "admin-audit-logs" as const;

interface UseAuditLogsOptions extends GetAuditLogsParams {
  enabled?: boolean;
}

/**
 * Server-paginated audit trail. All filtering runs server-side
 * (GetAuditLogsQueryHandler) so the client never downloads the whole trail.
 */
export function useAuditLogs(options: UseAuditLogsOptions = {}) {
  const {
    enabled = true,
    actorUserId,
    action,
    entityType,
    from,
    to,
    searchTerm,
    excludeSignIns,
    pageNumber = 1,
    pageSize = 20,
  } = options;

  return useQuery({
    queryKey: [
      ADMIN_AUDIT_LOGS_QUERY_KEY,
      actorUserId ?? "All",
      action?.trim() ?? "",
      entityType?.trim() ?? "",
      from ?? "",
      to ?? "",
      searchTerm?.trim() ?? "",
      excludeSignIns ? "hideSignIns" : "",
      pageNumber,
      pageSize,
    ],
    queryFn: () =>
      auditApi.getAuditLogs({
        actorUserId,
        action,
        entityType,
        from,
        to,
        searchTerm,
        excludeSignIns,
        pageNumber,
        pageSize,
      }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

/**
 * Lightweight action breakdown counters: one `pageSize: 1` request per audit action.
 * Provides real-time totals for the executive audit KPI strip.
 */
export function useAuditActionStats() {
  const actions: AuditAction[] = [
    "User.RoleChanged",
    "User.StatusChanged",
    "User.Created",
    "User.Updated",
  ];

  return useQueries({
    queries: actions.map((action) => ({
      queryKey: [
        ADMIN_AUDIT_LOGS_QUERY_KEY,
        "All",
        action,
        "",
        "",
        "",
        "",
        "",
        1,
        1,
      ],
      queryFn: () =>
        auditApi.getAuditLogs({
          action,
          pageNumber: 1,
          pageSize: 1,
        }),
      staleTime: 60_000,
    })),
  });
}
