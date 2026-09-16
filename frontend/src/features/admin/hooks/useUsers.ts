import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { usersApi } from '../api/usersApi'
import type { CreateUserRequest, GetUsersParams, UpdateUserRequest, UserRole, UserStatus } from '../types'


export const ADMIN_USERS_QUERY_KEY = 'admin-users' as const

/** Extract server error message or validation errors without leaking account-enumeration details (BR-04). */
export function getAdminApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ message?: string; errors?: Record<string, string[]> }>(error)) {
    const data = error.response?.data
    const fieldErrors = Object.values(data?.errors ?? {}).flat().filter(Boolean)
    if (fieldErrors.length > 0) return fieldErrors.join(' · ')
    if (data?.message && typeof data.message === 'string' && data.message !== 'Validation failed.') {
      return data.message
    }
  }
  return fallback
}

interface UseUsersOptions extends GetUsersParams {
  enabled?: boolean
}

/**
 * Server-paginated user list. Filtering/search/pagination run server-side
 * (GetUsersQueryHandler) so the client never downloads the whole table.
 */
export function useUsers(options: UseUsersOptions = {}) {
  const {
    enabled = true,
    role,
    status,
    searchTerm,
    createdFrom,
    createdTo,
    pageNumber = 1,
    pageSize = 20,
  } = options

  return useQuery({
    queryKey: [
      ADMIN_USERS_QUERY_KEY,
      role ?? 'All',
      status ?? 'All',
      searchTerm?.trim() ?? '',
      createdFrom ?? '',
      createdTo ?? '',
      pageNumber,
      pageSize,
    ],
    queryFn: () =>
      usersApi.getUsers({
        role,
        status,
        searchTerm,
        createdFrom,
        createdTo,
        pageNumber,
        pageSize,
      }),
    enabled,
    // Keep previous page visible while fetching next page (no layout flicker).
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}


function useInvalidateAdminUsers() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: [ADMIN_USERS_QUERY_KEY] })
  }
}

export function useCreateUser() {
  const invalidate = useInvalidateAdminUsers()
  return useMutation({
    mutationFn: (input: CreateUserRequest) => usersApi.createUser(input),
    onSuccess: () => invalidate(),
  })
}

export function useSetUserStatus() {
  const invalidate = useInvalidateAdminUsers()
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: UserStatus }) =>
      usersApi.setUserStatus(id, { status }),
    onSuccess: () => invalidate(),
  })
}

export function useChangeUserRole() {
  const invalidate = useInvalidateAdminUsers()
  return useMutation({
    mutationFn: ({ id, role }: { id: number; role: UserRole }) =>
      usersApi.changeUserRole(id, { role }),
    onSuccess: () => invalidate(),
  })
}

export function useUpdateUser() {
  const invalidate = useInvalidateAdminUsers()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUserRequest }) =>
      usersApi.updateUser(id, payload),
    onSuccess: () => invalidate(),
  })
}


/**
 * Lightweight dashboard counters: one `pageSize: 1` request per role.
 * Each response carries `totalCount`, so payloads stay tiny and cache is shared
 * with the management table via the same query-key prefix.
 */
export function useAdminRoleStats() {
  const roles: UserRole[] = [
    'Student',
    'Mentor',
    'Coordinator',
    'HopeSchoolRepresentative',
    'Admin',
  ]
  return useQueries({
    queries: roles.map((role) => ({
      queryKey: [ADMIN_USERS_QUERY_KEY, role, 'All', '', 1, 1],
      queryFn: () => usersApi.getUsers({ role, pageNumber: 1, pageSize: 1 }),
      staleTime: 60_000,
    })),
  })
}
