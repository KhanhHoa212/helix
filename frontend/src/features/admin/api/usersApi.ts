import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  CreateUserInput,
  UpdateUserInput,
  User,
  UserListParams,
} from "@/features/admin/types";
import type { UserRole, UserStatus } from "@/features/auth/types";

export const usersApi = {
  list: async (
    params: UserListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<User>> =>
    (
      await client.get<PagedResponse<User>>("/users", {
        ...config,
        params: {
          ...params,
          searchTerm: params.searchTerm?.trim() || undefined,
        },
      })
    ).data,
  get: async (id: number, config: ApiRequestConfig = {}): Promise<User> =>
    (await client.get<User>(`/users/${id}`, config)).data,
  create: async (
    input: CreateUserInput,
    config: ApiRequestConfig = {},
  ): Promise<User> =>
    (
      await client.post<User>(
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
  update: async (
    id: number,
    input: UpdateUserInput,
    config: ApiRequestConfig = {},
  ): Promise<User> =>
    (
      await client.put<User>(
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
  setStatus: async (
    id: number,
    status: UserStatus,
    config: ApiRequestConfig = {},
  ): Promise<User> =>
    (await client.patch<User>(`/users/${id}/status`, { status }, config)).data,
  setRole: async (
    id: number,
    role: UserRole,
    config: ApiRequestConfig = {},
  ): Promise<User> =>
    (await client.put<User>(`/users/${id}/role`, { role }, config)).data,
};
