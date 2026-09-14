import client from "../../../shared/api/client";
export const assignmentsApi = {
  list: async (params = {}, config = {}) =>
    (await client.get("/assignments", { ...config, params })).data,
  options: async (config = {}) =>
    (await client.get("/assignments/options", config)).data,
  create: async (input, config = {}) =>
    (await client.post("/assignments", input, config)).data,
  update: async (id, input, config = {}) =>
    (await client.put(`/assignments/${id}`, input, config)).data,
  open: async (id, expectedUpdatedAt, config = {}) =>
    (
      await client.post(
        `/assignments/${id}/publish`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  close: async (id, expectedUpdatedAt, config = {}) =>
    (
      await client.post(
        `/assignments/${id}/close`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  reopen: async (id, newDeadline, expectedUpdatedAt, config = {}) =>
    (
      await client.post(
        `/assignments/${id}/reopen`,
        { newDeadline, expectedUpdatedAt },
        config,
      )
    ).data,
  attachments: async (id, config = {}) =>
    (await client.get(`/assignments/${id}/attachments`, config)).data,
  addAttachment: async (id, file, onUploadProgress, config = {}) => {
    const form = new FormData();
    form.append("file", file);
    return (
      await client.post(`/assignments/${id}/attachments`, form, {
        ...config,
        onUploadProgress,
      })
    ).data;
  },
  deleteAttachment: async (id, attachmentId, config = {}) =>
    client.delete(`/assignments/${id}/attachments/${attachmentId}`, config),
  attachmentAccess: async (id, attachmentId, config = {}) =>
    (
      await client.get(
        `/assignments/${id}/attachments/${attachmentId}/access-url`,
        config,
      )
    ).data,
};
