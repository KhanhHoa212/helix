import client from "../../../shared/api/client";
export const sessionsApi = {
  list: async (params = {}, config = {}) =>
    (await client.get("/sessions", { ...config, params })).data,
  get: async (id, config = {}) =>
    (await client.get(`/sessions/${id}`, config)).data,
  options: async (config = {}) =>
    (await client.get("/sessions/options", config)).data,
  create: async (input, config = {}) =>
    (await client.post("/sessions", input, config)).data,
  updateSchedule: async (id, input, config = {}) =>
    (await client.put(`/sessions/${id}/schedule`, input, config)).data,
  updateTeachingDetails: async (id, input, config = {}) =>
    (await client.put(`/sessions/${id}/teaching-details`, input, config)).data,
  cancel: async (id, expectedUpdatedAt, config = {}) =>
    (await client.post(`/sessions/${id}/cancel`, { expectedUpdatedAt }, config))
      .data,
  complete: async (id, expectedUpdatedAt, config = {}) =>
    (
      await client.post(
        `/sessions/${id}/complete`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  materials: async (id, config = {}) =>
    (await client.get(`/sessions/${id}/materials`, config)).data,
  attachMaterial: async (id, materialId, displayOrder = 0, config = {}) =>
    (
      await client.post(
        `/sessions/${id}/materials/${materialId}`,
        { displayOrder },
        config,
      )
    ).data,
  detachMaterial: async (id, materialId, config = {}) =>
    client.delete(`/sessions/${id}/materials/${materialId}`, config),
};
