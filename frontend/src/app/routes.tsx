import { Routes, Route, Navigate } from 'react-router-dom'
import AuthLayout from '@/layouts/AuthLayout'
import DashboardLayout from '@/layouts/DashboardLayout'
import LoginPage from '@/features/auth/pages/LoginPage'
import NotFoundPage from '@/pages/NotFoundPage'
import UnauthorizedPage from '@/pages/UnauthorizedPage'

import { ProtectedRoute, useAuth } from '@/features/auth'
import { ROLES, ROUTES } from '@/shared/constants'

// Feature pages (Feature-based structure)
import { StudentDashboardPage } from '@/features/student'
import { MentorDashboardPage } from '@/features/mentor'
import {
  CoordinatorDashboardPage,
  ProgramsManagementPage,
  ProgramDetailPage,
  CoursesManagementPage,
  CourseDetailPage,
  ClassesManagementPage,
} from '@/features/coordinator'
import { HopeSchoolDashboardPage } from '@/features/hope-school'
import { AdminDashboardPage } from '@/features/admin'

/**
 * Redirects the root `/` path to the user's role-specific dashboard if logged in,
 * otherwise renders the LoginPage inside AuthLayout.
 */
function RootRoute() {
  const { isAuthenticated, role, getDefaultRouteForRole } = useAuth()
  if (isAuthenticated && role) {
    return <Navigate to={getDefaultRouteForRole(role)} replace />
  }
  return <LoginPage />
}

/**
 * Generic `/dashboard` redirector based on current user's role
 */
function DashboardRedirect() {
  const { isAuthenticated, role, getDefaultRouteForRole } = useAuth()
  if (!isAuthenticated) {
    return <Navigate to={ROUTES.LOGIN} replace />
  }
  return <Navigate to={getDefaultRouteForRole(role)} replace />
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public / Auth Routes */}
      <Route element={<AuthLayout />}>
        <Route index element={<RootRoute />} />
        <Route path="/login" element={<LoginPage />} />
      </Route>

      {/* Standalone Error / Authorization Screens */}
      <Route path={ROUTES.UNAUTHORIZED} element={<UnauthorizedPage />} />

      {/* Protected Dashboard Layout (Requires Authentication) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          {/* Generic dashboard route redirects to role's dashboard */}
          <Route path="/dashboard" element={<DashboardRedirect />} />

          {/* Student Routes */}
          <Route element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]} />}>
            <Route path={ROUTES.STUDENT_DASHBOARD} element={<StudentDashboardPage />} />
            <Route path="/student" element={<Navigate to={ROUTES.STUDENT_DASHBOARD} replace />} />
          </Route>

          {/* Mentor Routes */}
          <Route element={<ProtectedRoute allowedRoles={[ROLES.MENTOR]} />}>
            <Route path={ROUTES.MENTOR_DASHBOARD} element={<MentorDashboardPage />} />
            <Route path="/mentor" element={<Navigate to={ROUTES.MENTOR_DASHBOARD} replace />} />
          </Route>

          {/* Coordinator Routes */}
          <Route element={<ProtectedRoute allowedRoles={[ROLES.COORDINATOR]} />}>
            <Route path={ROUTES.COORDINATOR_DASHBOARD} element={<CoordinatorDashboardPage />} />
            <Route path={ROUTES.COORDINATOR_PROGRAMS} element={<ProgramsManagementPage />} />
            <Route path="/coordinator/programs/:programId" element={<ProgramDetailPage />} />
            <Route path={ROUTES.COORDINATOR_COURSES} element={<CoursesManagementPage />} />
            <Route path="/coordinator/programs/:programId/courses/:courseId" element={<CourseDetailPage />} />
            <Route path={ROUTES.COORDINATOR_CLASSES} element={<ClassesManagementPage />} />
            <Route path="/coordinator" element={<Navigate to={ROUTES.COORDINATOR_DASHBOARD} replace />} />
          </Route>

          {/* Hope School Representative Routes */}
          <Route element={<ProtectedRoute allowedRoles={[ROLES.HOPE_SCHOOL]} />}>
            <Route path={ROUTES.HOPE_SCHOOL_DASHBOARD} element={<HopeSchoolDashboardPage />} />
            <Route path="/hope-school" element={<Navigate to={ROUTES.HOPE_SCHOOL_DASHBOARD} replace />} />
          </Route>

          {/* System Administrator Routes */}
          <Route element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]} />}>
            <Route path={ROUTES.ADMIN_DASHBOARD} element={<AdminDashboardPage />} />
            <Route path="/admin" element={<Navigate to={ROUTES.ADMIN_DASHBOARD} replace />} />
          </Route>
        </Route>
      </Route>

      {/* Global 404 Catch-All */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default AppRoutes
