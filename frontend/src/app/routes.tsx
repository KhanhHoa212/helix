import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import AuthLayout from "@/layouts/AuthLayout";
import DashboardLayout from "@/layouts/DashboardLayout";
import LoginPage from "@/features/auth/pages/LoginPage";
import NotFoundPage from "@/pages/NotFoundPage";
import UnauthorizedPage from "@/pages/UnauthorizedPage";

import { ProtectedRoute, useAuth } from "@/features/auth";
import { ROLES, ROUTES } from "@/shared/constants";

// Role pages are loaded only after authorization resolves, keeping the public
// login bundle and each role workspace independent.
const StudentDashboardPage = lazy(
  () => import("@/features/student/pages/StudentDashboardPage"),
);
const LearningProfileWizard = lazy(
  () => import("@/features/student/pages/LearningProfileWizard"),
);
const StudentCoursesPage = lazy(
  () => import("@/features/student/pages/StudentCoursesPage"),
);
const StudentSessionsPage = lazy(
  () => import("@/features/student/pages/StudentSessionsPage"),
);
const StudentAssignmentsPage = lazy(
  () => import("@/features/student/pages/StudentAssignmentsPage"),
);
const StudentGradesPage = lazy(
  () => import("@/features/student/pages/StudentGradesPage"),
);
const StudentProgressPage = lazy(
  () => import("@/features/student/pages/StudentProgressPage"),
);
const PlacementIntroPage = lazy(() =>
  import("@/features/student/placement/pages/PlacementIntroPage").then((module) => ({
    default: module.PlacementIntroPage,
  })),
);
const PlacementTakePage = lazy(() =>
  import("@/features/student/placement/pages/PlacementTakePage").then((module) => ({
    default: module.PlacementTakePage,
  })),
);
const PlacementResultPage = lazy(() =>
  import("@/features/student/placement/pages/PlacementResultPage").then((module) => ({
    default: module.PlacementResultPage,
  })),
);
const MentorDashboardPage = lazy(
  () => import("@/features/mentor/pages/MentorDashboardPage"),
);
const MentorSessionsPage = lazy(
  () => import("@/features/mentor/learning/pages/MentorSessionsPage"),
);
const MentorAssignmentsPage = lazy(
  () => import("@/features/mentor/learning/pages/MentorAssignmentsPage"),
);
const CoordinatorDashboardPage = lazy(
  () => import("@/features/coordinator/pages/CoordinatorDashboardPage"),
);
const ProgramsManagementPage = lazy(() =>
  import("@/features/coordinator/pages/ProgramsManagementPage").then(
    (module) => ({
      default: module.ProgramsManagementPage,
    }),
  ),
);

const CoursesManagementPage = lazy(() =>
  import("@/features/coordinator/pages/CoursesManagementPage").then(
    (module) => ({
      default: module.CoursesManagementPage,
    }),
  ),
);

const ClassesManagementPage = lazy(() =>
  import("@/features/coordinator/pages/ClassesManagementPage").then(
    (module) => ({
      default: module.ClassesManagementPage,
    }),
  ),
);
const SessionManagementPage = lazy(
  () => import("@/features/coordinator/sessions/pages/SessionManagementPage"),
);
const AssessmentsManagementPage = lazy(() =>
  import("@/features/coordinator/assessments/pages/AssessmentsManagementPage").then(
    (module) => ({
      default: module.AssessmentsManagementPage,
    }),
  ),
);
const AssessmentDetailPage = lazy(() =>
  import("@/features/coordinator/assessments/pages/AssessmentDetailPage").then(
    (module) => ({
      default: module.AssessmentDetailPage,
    }),
  ),
);
const PlacementResultsPage = lazy(() =>
  import("@/features/coordinator/assessments/pages/PlacementResultsPage").then(
    (module) => ({
      default: module.PlacementResultsPage,
    }),
  ),
);
const HopeSchoolDashboardPage = lazy(
  () => import("@/features/hope-school/pages/HopeSchoolDashboardPage"),
);
const AdminDashboardPage = lazy(
  () => import("@/features/admin/pages/AdminDashboardPage"),
);
const AdminUserManagementPage = lazy(
  () => import("@/features/admin/pages/users/UserManagementPage"),
);
const AdminAuditLogPage = lazy(
  () => import("@/features/admin/pages/audit/AuditLogPage"),
);

/**
 * Redirects the root `/` path to the user's role-specific dashboard if logged in,
 * otherwise renders the LoginPage inside AuthLayout.
 */
function RootRoute() {
  const { isAuthenticated, role, getDefaultRouteForRole } = useAuth();
  if (isAuthenticated && role) {
    return <Navigate to={getDefaultRouteForRole(role)} replace />;
  }
  return <LoginPage />;
}

/**
 * Generic `/dashboard` redirector based on current user's role
 */
function DashboardRedirect() {
  const { isAuthenticated, role, getDefaultRouteForRole } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to={ROUTES.LOGIN} replace />;
  }
  return <Navigate to={getDefaultRouteForRole(role)} replace />;
}

function AppRoutes() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
          Đang tải không gian làm việc...
        </div>
      }
    >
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

            {/* Student Routes (Member 4 - Sơn) */}
            <Route element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]} />}>
              <Route
                path={ROUTES.STUDENT_DASHBOARD}
                element={<StudentDashboardPage />}
              />
              <Route path={ROUTES.LEARNING_PROFILE} element={<LearningProfileWizard />} />
              <Route path={ROUTES.STUDENT_PLACEMENT} element={<PlacementIntroPage />} />
              <Route
                path="/student/placement/take/:attemptId"
                element={<PlacementTakePage />}
              />
              <Route
                path="/student/placement/attempt/:attemptId/result"
                element={<PlacementResultPage />}
              />
              <Route path="/student/courses" element={<StudentCoursesPage />} />
              <Route path="/student/sessions" element={<StudentSessionsPage />} />
              <Route path="/student/assignments" element={<StudentAssignmentsPage />} />
              <Route path="/student/grades" element={<StudentGradesPage />} />
              <Route path="/student/progress" element={<StudentProgressPage />} />
              <Route
                path="/student"
                element={<Navigate to={ROUTES.STUDENT_DASHBOARD} replace />}
              />
            </Route>

            {/* Mentor Routes */}
            <Route element={<ProtectedRoute allowedRoles={[ROLES.MENTOR]} />}>
              <Route
                path={ROUTES.MENTOR_DASHBOARD}
                element={<MentorDashboardPage />}
              />
              <Route
                path={ROUTES.MENTOR_SESSIONS}
                element={<MentorSessionsPage />}
              />
              <Route
                path={ROUTES.MENTOR_ASSIGNMENTS}
                element={<MentorAssignmentsPage />}
              />
              <Route
                path="/mentor"
                element={<Navigate to={ROUTES.MENTOR_DASHBOARD} replace />}
              />
            </Route>

            {/* Coordinator Routes */}
            <Route
              element={<ProtectedRoute allowedRoles={[ROLES.COORDINATOR]} />}
            >
              <Route
                path={ROUTES.COORDINATOR_DASHBOARD}
                element={<CoordinatorDashboardPage />}
              />
              <Route
                path={ROUTES.COORDINATOR_SESSIONS}
                element={<SessionManagementPage />}
              />
              <Route
                path={ROUTES.COORDINATOR_PROGRAMS}
                element={<ProgramsManagementPage />}
              />

              <Route
                path={ROUTES.COORDINATOR_COURSES}
                element={<CoursesManagementPage />}
              />

              <Route
                path={ROUTES.COORDINATOR_CLASSES}
                element={<ClassesManagementPage />}
              />
              <Route
                path={ROUTES.COORDINATOR_ASSESSMENTS}
                element={<AssessmentsManagementPage />}
              />
              <Route
                path={`${ROUTES.COORDINATOR_ASSESSMENTS}/:assessmentId`}
                element={<AssessmentDetailPage />}
              />
              <Route
                path={ROUTES.COORDINATOR_PLACEMENT_RESULTS}
                element={<PlacementResultsPage />}
              />
              <Route
                path="/coordinator"
                element={<Navigate to={ROUTES.COORDINATOR_DASHBOARD} replace />}
              />
            </Route>

            {/* Hope School Representative Routes */}
            <Route
              element={<ProtectedRoute allowedRoles={[ROLES.HOPE_SCHOOL]} />}
            >
              <Route
                path={ROUTES.HOPE_SCHOOL_DASHBOARD}
                element={<HopeSchoolDashboardPage />}
              />
              <Route
                path="/hope-school"
                element={<Navigate to={ROUTES.HOPE_SCHOOL_DASHBOARD} replace />}
              />
            </Route>

            {/* System Administrator Routes */}
            <Route element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]} />}>
              <Route
                path={ROUTES.ADMIN_DASHBOARD}
                element={<AdminDashboardPage />}
              />
              <Route
                path={ROUTES.ADMIN_USERS}
                element={<AdminUserManagementPage />}
              />
              <Route
                path={ROUTES.ADMIN_AUDIT_LOGS}
                element={<AdminAuditLogPage />}
              />
              <Route
                path="/admin"
                element={<Navigate to={ROUTES.ADMIN_DASHBOARD} replace />}
              />
            </Route>
          </Route>
        </Route>

        {/* Global 404 Catch-All */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export default AppRoutes;
