import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { auditApi } from '../api/auditApi'
import type { GetAuditLogsParams } from '../types'

export const ADMIN_AUDIT_LOGS_QUERY_KEY = 'admin-audit-logs' as const

interface UseAuditLogsOptions extends GetAuditLogsParams {
  enabled?: boolean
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
    pageNumber = 1,
    pageSize = 20,
  } = options

  return useQuery({
    queryKey: [
      ADMIN_AUDIT_LOGS_QUERY_KEY,
      actorUserId ?? 'All',
      action?.trim() ?? '',
      entityType?.trim() ?? '',
      from ?? '',
      to ?? '',
      searchTerm?.trim() ?? '',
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
        pageNumber,
        pageSize,
      }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}
