import axiosInstance from '@/shared/api/axiosInstance'
import type {
  AuthResponse,
  GoogleLoginRequest,
  LoginRequest,
  LoginResponse,
  RefreshResponse,
} from '../types'

export const authApi = {
  /**
   * Authenticates using Google ID Token.
   * RefreshToken is set in a secure HttpOnly cookie by backend.
   */
  async googleLogin(credential: string): Promise<AuthResponse> {
    const response = await axiosInstance.post<AuthResponse>('/auth/google', {
      credential,
    } satisfies GoogleLoginRequest)
    return response.data
  },

  /**
   * Silently refreshes access token using the HttpOnly cookie.
   * Returns 200 with { isAuthenticated: false } if unauthenticated (no console errors).
   */
  async refreshSession(): Promise<RefreshResponse> {
    const response = await axiosInstance.post<RefreshResponse>('/auth/refresh')
    return response.data
  },

  /**
   * Revokes session in database and clears the HttpOnly cookie.
   */
  async logout(): Promise<void> {
    await axiosInstance.post('/auth/logout')
  },

  /**
   * Password login (for system administration fallback).
   */
  async login(payload: LoginRequest): Promise<LoginResponse> {
    const response = await axiosInstance.post<LoginResponse>('/auth/login', payload)
    return response.data
  },
}
