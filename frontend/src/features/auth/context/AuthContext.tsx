import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react'
import { ROLES, ROUTES, type RoleType } from '@/shared/constants'
import { setAccessToken } from '@/shared/api/axiosInstance'
import { authApi } from '../api/authApi'
import type { AuthUser, AuthResponse } from '../types'

export type { AuthUser }

export interface AuthContextType {
  user: AuthUser | null
  token: string | null
  role: RoleType | null
  isAuthenticated: boolean
  isLoading: boolean
  loginWithGoogle: (credential: string) => Promise<AuthUser>
  loginWithCredentials: (email: string, password: string) => Promise<AuthUser>
  loginAsDevRole: (targetRole: RoleType) => AuthUser
  switchDevRole: (targetRole: RoleType) => AuthUser
  logout: () => Promise<void>
  getDefaultRouteForRole: (role?: string | null) => string
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Map backend role string to standard frontend RoleType and route
  const normalizeRole = useCallback((rawRole?: string | null): RoleType | null => {
    if (!rawRole) return null
    const lower = rawRole.toLowerCase().replace(/_/g, '')
    if (lower === 'admin') return ROLES.ADMIN
    if (lower === 'student') return ROLES.STUDENT
    if (lower === 'mentor') return ROLES.MENTOR
    if (lower === 'coordinator') return ROLES.COORDINATOR
    if (lower.includes('hope')) return ROLES.HOPE_SCHOOL
    return null
  }, [])

  const getDefaultRouteForRole = useCallback(
    (targetRole?: string | null): string => {
      const r = normalizeRole(targetRole || user?.role)
      switch (r) {
        case ROLES.STUDENT:
          return ROUTES.STUDENT_DASHBOARD
        case ROLES.MENTOR:
          return ROUTES.MENTOR_DASHBOARD
        case ROLES.COORDINATOR:
          return ROUTES.COORDINATOR_DASHBOARD
        case ROLES.HOPE_SCHOOL:
          return ROUTES.HOPE_SCHOOL_DASHBOARD
        case ROLES.ADMIN:
          return ROUTES.ADMIN_DASHBOARD
        default:
          return ROUTES.LOGIN
      }
    },
    [normalizeRole, user?.role]
  )

  const parseUser = useCallback(
    (rawUser: AuthResponse['user']): AuthUser => {
      const fullName = (rawUser.fullName || rawUser.email || '').trim()
      const parts = fullName.split(/\s+/)
      const lastName = parts.length > 1 ? parts[0] : ''
      const firstName = parts.length > 1 ? parts.slice(1).join(' ') : parts[0] || ''

      return {
        id: rawUser.id,
        email: rawUser.email,
        fullName,
        firstName,
        lastName,
        role: normalizeRole(rawUser.role) || (rawUser.role as RoleType),
        status: rawUser.status,
        avatarUrl: rawUser.avatarUrl,
      }
    },
    [normalizeRole]
  )

  // Silently restore session on mount using HttpOnly cookie (RefreshToken)
  useEffect(() => {
    let isMounted = true
    const hasPreviousSession = localStorage.getItem('helix_has_session') === '1'

    if (!hasPreviousSession) {
      setIsLoading(false)
      return
    }

    const restoreSession = async () => {
      try {
        const data = await authApi.refreshSession()
        if (isMounted) {
          if (data?.isAuthenticated && data.accessToken && data.user) {
            const normalizedUser = parseUser(data.user)
            setUser(normalizedUser)
            setToken(data.accessToken)
            setAccessToken(data.accessToken)
            localStorage.setItem('helix_has_session', '1')
          } else {
            setUser(null)
            setToken(null)
            setAccessToken(null)
            localStorage.removeItem('helix_has_session')
          }
        }
      } catch {
        // Session expired or revoked
        if (isMounted) {
          setUser(null)
          setToken(null)
          setAccessToken(null)
          localStorage.removeItem('helix_has_session')
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    restoreSession()

    return () => {
      isMounted = false
    }
  }, [parseUser])

  const loginWithGoogle = async (credential: string): Promise<AuthUser> => {
    const data = await authApi.googleLogin(credential)
    const normalizedUser = parseUser(data.user)

    // Save access token strictly in-memory (never in localStorage)
    setUser(normalizedUser)
    setToken(data.accessToken)
    setAccessToken(data.accessToken)
    localStorage.setItem('helix_has_session', '1')

    return normalizedUser
  }

  const loginWithCredentials = async (email: string, password: string): Promise<AuthUser> => {
    const data = await authApi.login({ email, password })
    const normalizedUser = parseUser(data.user)

    // Save access token strictly in-memory (never in localStorage)
    setUser(normalizedUser)
    setToken(data.accessToken)
    setAccessToken(data.accessToken)
    localStorage.setItem('helix_has_session', '1')

    return normalizedUser
  }

  const getDevUserForRole = useCallback((targetRole: RoleType): AuthUser => {
    switch (targetRole) {
      case ROLES.ADMIN:
        return {
          id: 'dev-admin-id',
          email: 'admin@helix.com',
          fullName: 'Nguyễn Hữu Sơn (Admin)',
          firstName: 'Sơn',
          lastName: 'Nguyễn Hữu',
          role: ROLES.ADMIN,
          status: 'Active',
        }
      case ROLES.COORDINATOR:
        return {
          id: 'dev-coord-id',
          email: 'coordinator@helix.fpt.edu.vn',
          fullName: 'Dương Khánh Hòa (Coordinator)',
          firstName: 'Hòa',
          lastName: 'Dương Khánh',
          role: ROLES.COORDINATOR,
          status: 'Active',
        }
      case ROLES.MENTOR:
        return {
          id: 'dev-mentor-id',
          email: 'mentor.thanh@helix.edu.vn',
          fullName: 'Trần Bá Đại (Mentor)',
          firstName: 'Đại',
          lastName: 'Trần Bá',
          role: ROLES.MENTOR,
          status: 'Active',
        }
      case ROLES.STUDENT:
        return {
          id: 'dev-student-id',
          email: 'student.hope01@helix.edu.vn',
          fullName: 'Nguyễn Phúc Hào (Student)',
          firstName: 'Hào',
          lastName: 'Nguyễn Phúc',
          role: ROLES.STUDENT,
          status: 'Active',
        }
      case ROLES.HOPE_SCHOOL:
        return {
          id: 'dev-hope-id',
          email: 'representative@hopeschool.edu.vn',
          fullName: 'Lê Tất Kiên (Hope School Rep)',
          firstName: 'Kiên',
          lastName: 'Lê Tất',
          role: ROLES.HOPE_SCHOOL,
          status: 'Active',
        }
      default:
        return {
          id: 'dev-admin-id',
          email: 'admin@helix.com',
          fullName: 'Nguyễn Hữu Sơn (Admin)',
          firstName: 'Sơn',
          lastName: 'Nguyễn Hữu',
          role: ROLES.ADMIN,
          status: 'Active',
        }
    }
  }, [])

  const loginAsDevRole = useCallback((targetRole: RoleType): AuthUser => {
    const devUser = getDevUserForRole(targetRole)
    const fakeToken = `dev-token-${targetRole.toLowerCase()}`
    setUser(devUser)
    setToken(fakeToken)
    setAccessToken(fakeToken)
    localStorage.setItem('helix_has_session', '1')
    return devUser
  }, [getDevUserForRole])

  const switchDevRole = useCallback((targetRole: RoleType): AuthUser => {
    return loginAsDevRole(targetRole)
  }, [loginAsDevRole])

  const logout = async () => {
    try {
      await authApi.logout()
    } catch (e) {
      console.error('Logout error:', e)
    } finally {
      setUser(null)
      setToken(null)
      setAccessToken(null)
      localStorage.removeItem('helix_has_session')
    }
  }

  const value: AuthContextType = {
    user,
    token,
    role: normalizeRole(user?.role),
    isAuthenticated: Boolean(user),
    isLoading,
    loginWithGoogle,
    loginWithCredentials,
    loginAsDevRole,
    switchDevRole,
    logout,
    getDefaultRouteForRole,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
