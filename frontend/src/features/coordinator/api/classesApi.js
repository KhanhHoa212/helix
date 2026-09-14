import client from "../../../shared/api/client";
export const classesApi = {
  list: async (params = {}, config = {}) =>
    (await client.get("/classes", { ...config, params })).data,
  get: async (id, config = {}) =>
    (await client.get(`/classes/${id}`, config)).data,
  create: async (input, config = {}) =>
    (await client.post("/classes", input, config)).data,
  update: async (id, input, config = {}) =>
    (await client.put(`/classes/${id}`, { ...input, id }, config)).data,
  delete: async (id, config = {}) =>
    (await client.delete(`/classes/${id}`, config)).data,
  availableMentors: async (config = {}) =>
    (await client.get("/classes/available-mentors", config)).data,
  assignMentor: async (id, mentorId, config = {}) =>
    (await client.post(`/classes/${id}/assign-mentor`, { mentorId }, config))
      .data,
  removeMentor: async (id, config = {}) =>
    (await client.post(`/classes/${id}/remove-mentor`, {}, config)).data,
  generateSessions: async (id, input, config = {}) =>
    (await client.post(`/classes/${id}/generate-sessions`, input, config)).data,
};
