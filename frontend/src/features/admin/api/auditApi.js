import client from "../../../shared/api/client";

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
          pageSize: params.pageSize || 20,
        },
      })
    ).data,
};
