import client from "../../../shared/api/client";
export const programsApi = {
  list: async (params = {}, config = {}) =>
    (await client.get("/programs", { ...config, params })).data,
  get: async (id, config = {}) =>
    (await client.get(`/programs/${id}`, config)).data,
  create: async (input, config = {}) =>
    (await client.post("/programs", input, config)).data,
  update: async (id, input, config = {}) =>
    (await client.put(`/programs/${id}`, { ...input, id }, config)).data,
  delete: async (id, config = {}) =>
    (await client.delete(`/programs/${id}`, config)).data,
};
