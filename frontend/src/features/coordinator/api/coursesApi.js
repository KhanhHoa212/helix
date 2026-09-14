import client from "../../../shared/api/client";
export const coursesApi = {
  list: async (params = {}, config = {}) =>
    (await client.get("/courses", { ...config, params })).data,
  get: async (id, config = {}) =>
    (await client.get(`/courses/${id}`, config)).data,
  create: async (input, config = {}) =>
    (await client.post("/courses", input, config)).data,
  update: async (id, input, config = {}) =>
    (await client.put(`/courses/${id}`, { ...input, id }, config)).data,
  delete: async (id, config = {}) =>
    (await client.delete(`/courses/${id}`, config)).data,
};
