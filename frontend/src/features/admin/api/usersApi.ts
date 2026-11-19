import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  BulkImportResult,
  BulkImportRowInput,
  BulkImportValidationResult,
  ChangeUserRoleRequest,
  ClassLookupProgram,
  CreateUserInput,
  CreateUserRequest,
  GetUsersParams,
  ResendActivationResult,
  SetUserStatusRequest,
  UpdateUserInput,
  UpdateUserRequest,
  User,
  UserDto,
  UserListParams,
  UserSummary,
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
          searchTerm: params.searchTerm?.trim() || undefined,
          role: params.role || undefined,
          status: params.status || undefined,
          createdFrom: params.createdFrom || undefined,
          createdTo: params.createdTo || undefined,
          pageNumber: params.pageNumber || 1,
          pageSize: params.pageSize || 20,
        },
      })
    ).data,
  get: async (id: number, config: ApiRequestConfig = {}): Promise<User> =>
    (await client.get<User>(`/users/${id}`, config)).data,
  summary: async (config: ApiRequestConfig = {}): Promise<UserSummary> =>
    (await client.get<UserSummary>("/users/summary", config)).data,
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
  getUsers: async (
    params: GetUsersParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<UserDto>> =>    usersApi.list(
      {
        searchTerm: params.searchTerm,
        role: params.role ?? "",
        status: params.status ?? "",
        createdFrom: params.createdFrom,
        createdTo: params.createdTo,
        pageNumber: params.pageNumber,
        pageSize: params.pageSize,
      },
      config,
    ),
  createUser: async (
    input: CreateUserRequest,
    config: ApiRequestConfig = {},
  ): Promise<UserDto> =>
    usersApi.create(
      {
        fullName: input.fullName,
        email: input.email,
        password: input.password,
        role: input.role,
        phone: input.phone,
      },
      config,
    ),
  updateUser: async (
    id: number,
    input: UpdateUserRequest,
    config: ApiRequestConfig = {},
  ): Promise<UserDto> =>
    usersApi.update(
      id,
      {
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
        status: input.status,
      },
      config,
    ),
  setUserStatus: async (
    id: number,
    input: SetUserStatusRequest,
    config: ApiRequestConfig = {},
  ): Promise<UserDto> => usersApi.setStatus(id, input.status, config),
  changeUserRole: async (
    id: number,
    input: ChangeUserRoleRequest,
    config: ApiRequestConfig = {},
  ): Promise<UserDto> => usersApi.setRole(id, input.role, config),
  downloadImportTemplate: async (
    language?: string,
    config: ApiRequestConfig = {},
  ): Promise<Blob> =>
    (
      await client.get<Blob>("/users/import/template", {
        params: { language, ...config.params },
        ...config,
        responseType: "blob",
      })
    ).data,
  validateImportFile: async (
    file: File,
    config: ApiRequestConfig = {},
  ): Promise<BulkImportValidationResult> => {
    const formData = new FormData();
    formData.append("file", file);
    return (
      await client.post<BulkImportValidationResult>(
        "/users/import/validate",
        formData,
        {
          ...config,
          headers: {
            ...config.headers,
            "Content-Type": "multipart/form-data",
          },
        },
      )
    ).data;
  },
  confirmBulkImport: async (
    clientRequestId: string,
    rows: BulkImportRowInput[],
    fileName?: string,
    classId?: number | null,
    config: ApiRequestConfig = {},
  ): Promise<BulkImportResult> =>
    (
      await client.post<BulkImportResult>(
        "/users/import/confirm",
        { clientRequestId, rows, fileName, classId: classId ?? null },
        config,
      )
    ).data,
  getClassLookup: async (
    config: ApiRequestConfig = {},
  ): Promise<ClassLookupProgram[]> =>
    (await client.get<ClassLookupProgram[]>("/classes/lookup", config)).data,
  resendActivationEmail: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ResendActivationResult> =>
    (
      await client.post<ResendActivationResult>(
        `/users/${id}/resend-activation`,
        {},
        config,
      )
    ).data,
  unlinkGoogleAccount: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<void> => {
    await client.delete(`/users/${id}/google-link`, config);
  },
};
