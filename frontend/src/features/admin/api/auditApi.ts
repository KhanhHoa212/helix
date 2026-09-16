import client from "@/shared/api/client";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AuditLog,
  AuditLogDto,
  AuditLogParams,
  GetAuditLogsParams,
} from "@/features/admin/types";

export const auditApi = {
  list: async (
    params: AuditLogParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<AuditLog>> =>
    (
      await client.get<PagedResponse<AuditLog>>("/auditlogs", {
        ...config,
        params: {
          actorUserId: params.actorUserId || undefined,
          action: params.action?.trim() || undefined,
          entityType: params.entityType?.trim() || undefined,
          from: params.from || undefined,
          to: params.to || undefined,
          searchTerm: params.searchTerm?.trim() || undefined,
          pageNumber: params.pageNumber || 1,
          pageSize: params.pageSize || DEFAULT_PAGE_SIZE,
        },
      })
    ).data,
  getAuditLogs: async (
    params: GetAuditLogsParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<AuditLogDto>> =>
    auditApi.list(
      {
        actorUserId: params.actorUserId,
        action: params.action,
        entityType: params.entityType,
        from: params.from,
        to: params.to,
        pageNumber: params.pageNumber,
        pageSize: params.pageSize,
      },
      config,
    ),
};
