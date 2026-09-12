import type { RoleType } from '@/shared/constants'

/**
 * Auth feature types
 */

export interface AuthUser {
  id: number | string
  email: string
  fullName: string
  firstName: string
  lastName: string
  role: RoleType
  status?: 'Active' | 'Pending' | 'Inactive'
  avatarUrl?: string
}

export interface GoogleLoginRequest {
  credential: string
}

export interface AuthResponse {
  accessToken: string
  user: {
    id: number | string
    email: string
    fullName: string
    role: string
    status?: 'Active' | 'Pending' | 'Inactive'
    avatarUrl?: string
  }
}

export interface RefreshResponse {
  isAuthenticated: boolean
  accessToken?: string
  user?: {
    id: number | string
    email: string
    fullName: string
    role: string
    status?: 'Active' | 'Pending' | 'Inactive'
    avatarUrl?: string
  }
}

export interface LoginRequest {
  email: string
  password: string
}

export interface LoginResponse {
  accessToken: string
  expiresAt: string
  user: {
    id: number | string
    email: string
    fullName: string
    role: string
    status?: 'Active' | 'Pending' | 'Inactive'
    avatarUrl?: string
  }
}
