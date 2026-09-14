import axiosInstance from '@/shared/api/axiosInstance'
import { API_ENDPOINTS } from '@/shared/constants'
import type { PagedResponse } from '@/shared/types'
import type { AuditLogDto, GetAuditLogsParams } from '../types'

/**
 * Admin Audit Trail API (read-only — rows are written server-side by AuditBehavior).
 * Endpoint requires AdminOnly policy (BR-06).
 */
export const auditApi = {
  getAuditLogs: async (params?: GetAuditLogsParams) => {
    const res = await axiosInstance.get<PagedResponse<AuditLogDto>>(API_ENDPOINTS.AUDIT_LOGS, {
      params: {
        actorUserId: params?.actorUserId,
        action: params?.action?.trim() || undefined,
        entityType: params?.entityType?.trim() || undefined,
        from: params?.from || undefined,
        to: params?.to || undefined,
        pageNumber: params?.pageNumber ?? 1,
        pageSize: params?.pageSize ?? 20,
      },
    })
    return res.data
  },
}
