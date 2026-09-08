/**
 * Auth feature types
 *
 * Contains types specific to the authentication domain.
 * Generic API types (ApiResponse, PagedResponse, UserInfo) remain in shared/types.
 */

/** Request payload for admin local-credential login */
export interface LoginRequest {
  email: string
  password: string
}

/** Response from admin login endpoint */
export interface LoginResponse {
  accessToken: string
  refreshToken: string
  expiresAt: string
}
