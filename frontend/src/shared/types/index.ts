/**
 * Shared API types
 *
 * Contains generic types used across multiple features.
 * Feature-specific types (e.g. LoginRequest, LoginResponse) belong inside their respective feature's types/.
 */

export interface ApiResponse<T> {
  success: boolean
  message?: string
  data?: T
  errors?: Record<string, string[]>
}

export interface PagedResponse<T> {
  items: T[]
  pageNumber: number
  pageSize: number
  totalCount: number
  totalPages: number
  hasPreviousPage: boolean
  hasNextPage: boolean
}

export interface UserInfo {
  id: string
  email: string
  firstName: string
  lastName: string
  role: string
}
