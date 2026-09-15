import client from "../../../shared/api/client";
import { DEFAULT_PAGE_SIZE } from "../../../shared/constants/pagination";

export const auditApi = {
  list: async (params = {}, config = {}) =>
    (
      await client.get("/auditlogs", {
        ...config,
        params: {
          actorUserId: params.actorUserId || undefined,
          action: params.action?.trim() || undefined,
          entityType: params.entityType?.trim() || undefined,
          from: params.from || undefined,
          to: params.to || undefined,
          pageNumber: params.pageNumber || 1,
          pageSize: params.pageSize || DEFAULT_PAGE_SIZE,
        },
      })
    ).data,
};
