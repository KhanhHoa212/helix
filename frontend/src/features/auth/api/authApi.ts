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
    try {
      const response = await axiosInstance.post<RefreshResponse>('/auth/refresh')
      return response.data
    } catch {
      if (import.meta.env.DEV && typeof window !== 'undefined') {
        const saved = localStorage.getItem('helix_dev_user')
        if (saved) {
          try {
            const parsed = JSON.parse(saved)
            if (parsed?.user) {
              return {
                isAuthenticated: true,
                accessToken: parsed.token || 'mock_dev_token',
                user: parsed.user,
              }
            }
          } catch {
            // ignore
          }
        }
      }
      return { isAuthenticated: false }
    }
  },

  /**
   * Revokes session in database and clears the HttpOnly cookie.
   */
  async logout(): Promise<void> {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('helix_dev_user')
    }
    try {
      await axiosInstance.post('/auth/logout')
    } catch {
      // ignore network errors on dev logout
    }
  },

  /**
   * Password login (for system administration fallback and local development).
   */
  async login(payload: LoginRequest): Promise<LoginResponse> {
    try {
      const response = await axiosInstance.post<LoginResponse>('/auth/login', payload)
      return response.data
    } catch (error) {
      if (
        import.meta.env.DEV &&
        payload.email.toLowerCase().includes('student') &&
        (payload.password === 'Helix@123' || payload.password === '123456')
      ) {
        const devData: LoginResponse = {
          accessToken: 'mock_student_dev_token_' + Date.now(),
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          user: {
            id: 'stu-seeded-01',
            email: payload.email,
            fullName: 'Nguyễn Văn Sơn',
            role: 'student',
            status: 'Active',
          },
        }
        if (typeof window !== 'undefined') {
          localStorage.setItem('helix_dev_user', JSON.stringify({ token: devData.accessToken, user: devData.user }))
        }
        return devData
      }
      throw error
    }
  },
}
