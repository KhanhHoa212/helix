import client from "../../../shared/api/client";
export const submissionsApi = {
  list: async (params = {}, config = {}) =>
    (await client.get("/submissions", { ...config, params })).data,
  get: async (id, config = {}) =>
    (await client.get(`/submissions/${id}`, config)).data,
  create: async (
    { assignmentId, textResponse, files },
    onUploadProgress,
    config = {},
  ) => {
    const form = new FormData();
    form.append("AssignmentId", assignmentId);
    if (textResponse) form.append("TextResponse", textResponse);
    files.forEach((file) => form.append("Files", file));
    return (
      await client.post("/submissions", form, {
        ...config,
        headers: { "Idempotency-Key": crypto.randomUUID() },
        onUploadProgress,
      })
    ).data;
  },
  withdraw: async (id, expectedUpdatedAt, config = {}) =>
    client.delete(`/submissions/${id}`, {
      ...config,
      data: { expectedUpdatedAt },
    }),
  fileAccess: async (id, fileId, config = {}) =>
    (await client.get(`/submissions/${id}/files/${fileId}/access-url`, config))
      .data,
};
