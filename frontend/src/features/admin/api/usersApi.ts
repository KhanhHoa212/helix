import axiosInstance from '@/shared/api/axiosInstance'
import { API_ENDPOINTS } from '@/shared/constants'
import type { PagedResponse } from '@/shared/types'
import type {
  ChangeUserRoleRequest,
  CreateUserRequest,
  GetUsersParams,
  SetUserStatusRequest,
  UpdateUserRequest,
  UserDto,
} from '../types'


/**
 * Admin User Management API.
 * All endpoints require AdminOnly policy server-side (BR-06).
 * Always call through shared axiosInstance: Bearer injection + silent 401 refresh.
 */
export const usersApi = {
  getUsers: async (params?: GetUsersParams) => {
    const res = await axiosInstance.get<PagedResponse<UserDto>>(API_ENDPOINTS.USERS, {
      params: {
        role: params?.role,
        status: params?.status,
        // Backend GetUsersQueryHandler binds `SearchTerm`; trim client-side to avoid noise queries.
        searchTerm: params?.searchTerm?.trim() || undefined,
        createdFrom: params?.createdFrom || undefined,
        createdTo: params?.createdTo || undefined,
        pageNumber: params?.pageNumber ?? 1,
        pageSize: params?.pageSize ?? 20,
      },
    })
    return res.data
  },


  getUserById: async (id: number) => {
    const res = await axiosInstance.get<UserDto>(`${API_ENDPOINTS.USERS}/${id}`)
    return res.data
  },

  createUser: async (payload: CreateUserRequest) => {
    const res = await axiosInstance.post<UserDto>(API_ENDPOINTS.USERS, {
      fullName: payload.fullName.trim(),
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      role: payload.role,
      phone: payload.phone?.trim() || null,
    })
    return res.data
  },

  setUserStatus: async (id: number, payload: SetUserStatusRequest) => {
    const res = await axiosInstance.patch<UserDto>(
      `${API_ENDPOINTS.USERS}/${id}/status`,
      payload,
    )
    return res.data
  },

  changeUserRole: async (id: number, payload: ChangeUserRoleRequest) => {
    const res = await axiosInstance.put<UserDto>(`${API_ENDPOINTS.USERS}/${id}/role`, payload)
    return res.data
  },

  updateUser: async (id: number, payload: UpdateUserRequest) => {
    const res = await axiosInstance.put<UserDto>(`${API_ENDPOINTS.USERS}/${id}`, {
      fullName: payload.fullName.trim(),
      phone: payload.phone?.trim() || null,
      role: payload.role,
      status: payload.status,
    })
    return res.data
  },
}

