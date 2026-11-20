import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { normalizeApiError } from '@/shared/api/apiError'
import { getErrorMessage } from '@/shared/i18n/errorMessages'
import { usersApi } from '../api/usersApi'
import type { CreateUserRequest, GetUsersParams, UpdateUserRequest, UserRole, UserStatus } from '../types'


export const ADMIN_USERS_QUERY_KEY = 'admin-users' as const

/** Extract server error message or validation errors without leaking account-enumeration details (BR-04). */
export function getAdminApiErrorMessage(error: unknown, fallback: string): string {
  const normalized = normalizeApiError(error, fallback)
  const localized = getErrorMessage(normalized)
  if (localized && localized !== normalized.message) return localized
  const fieldErrors = Object.values(normalized.fieldErrors ?? {}).flat().filter(Boolean)
  if (fieldErrors.length > 0) return fieldErrors.join(' · ')
  return localized || normalized.message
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

export function useResendActivationEmail() {
  const invalidate = useInvalidateAdminUsers()
  return useMutation({
    mutationFn: (id: number) => usersApi.resendActivationEmail(id),
    onSuccess: () => invalidate(),
  })
}

export function useUnlinkGoogleAccount() {
  const invalidate = useInvalidateAdminUsers()
  return useMutation({
    mutationFn: (id: number) => usersApi.unlinkGoogleAccount(id),
    onSuccess: () => invalidate(),
  })
}


/**
 * Single-shot dashboard counters from GET /users/summary: one HTTP request
 * and one GROUP BY query instead of one request per counter (N+1).
 */
export function useUserSummary(enabled = true) {
  return useQuery({
    queryKey: [ADMIN_USERS_QUERY_KEY, 'summary'],
    queryFn: () => usersApi.summary(),
    enabled,
    staleTime: 30_000,
  })
}
