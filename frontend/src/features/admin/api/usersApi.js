import client from "../../../shared/api/client";

export const usersApi = {
  list: async (params = {}, config = {}) =>
    (
      await client.get("/users", {
        ...config,
        params: {
          ...params,
          searchTerm: params.searchTerm?.trim() || undefined,
        },
      })
    ).data,
  get: async (id, config = {}) =>
    (await client.get(`/users/${id}`, config)).data,
  create: async (input, config = {}) =>
    (
      await client.post(
        "/users",
        {
          fullName: input.fullName.trim(),
          email: input.email.trim().toLowerCase(),
          password: input.password,
          role: input.role,
          phone: input.phone?.trim() || null,
        },
        config,
      )
    ).data,
  update: async (id, input, config = {}) =>
    (
      await client.put(
        `/users/${id}`,
        {
          fullName: input.fullName.trim(),
          phone: input.phone?.trim() || null,
          role: input.role,
          status: input.status,
        },
        config,
      )
    ).data,
  setStatus: async (id, status, config = {}) =>
    (await client.patch(`/users/${id}/status`, { status }, config)).data,
  setRole: async (id, role, config = {}) =>
    (await client.put(`/users/${id}/role`, { role }, config)).data,
};
