/**
 * Auth feature
 *
 * Handles authentication flows:
 * - Google SSO for Students, Mentors, Coordinators, and Hope School Representatives
 * - Admin local-credential login for System Administrators
 * - Role-based authorization guards and session management
 */

export * from './types'
export {
  AuthContext,
  AuthProvider,
  useAuth,
  type AuthUser,
  type AuthContextType,
} from './context/AuthContext'
export { ProtectedRoute } from './components/ProtectedRoute'
