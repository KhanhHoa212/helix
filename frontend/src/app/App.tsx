import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ServerConnectionBanner from "@/components/common/ServerConnectionBanner";
import { MaintenanceNoticeBanner } from "@/features/maintenance";
import {
  Navigate,
  Route,
  Routes,
  useParams,
  useSearchParams,
} from "react-router-dom";
import AdminLayout from "@/layouts/AdminLayout";
import AppShell from "@/layouts/AppShell";
import {
  AuthProvider,
  getDefaultRouteForRole,
  useAuth,
} from "@/features/auth/AuthContext";
import { SystemErrorPage } from "@/features/system-error";
import { ClassAssistantStateProvider } from "@/features/class-assistant/state/ClassAssistantStateProvider";
import { PhinDockProvider } from "@/features/phin-dock/PhinDockProvider";
import ProtectedRoute from "@/features/auth/ProtectedRoute";
import {
  LoadingState,
  UnavailableState,
} from "@/components/common/AsyncStates";
import type { AuthSession, UserRole } from "@/features/auth/types";
import AiPracticePage from "@/features/student/ai-practice/pages/AiPracticePage";
import DictationGameArenaPage from "@/features/student/dictation-practice/pages/DictationGameArenaPage";
import ScrollToHash from "@/components/common/ScrollToHash";
import StudentPondGate from "@/features/student/pond/StudentPondGate";
import PondLoginReward from "@/features/student/pond/PondLoginReward";
import { useTranslation } from "@/shared/i18n";
import {
  setPreferenceUserScope,
  useNavLayout,
} from "@/shared/ui/layoutPreferences";
import { AcademicRoutesProvider } from "@/features/coordinator/AcademicRoutesContext";

const AiQuestionWorkspacePage = lazy(
  () =>
    import("@/features/coordinator/assessments/pages/AiQuestionWorkspacePage"),
);
const QuestionSetEditorPage = lazy(
  () =>
    import("@/features/coordinator/assessments/pages/QuestionSetEditorPage"),
);

const LoginPage = lazy(() => import("@/features/auth/pages/LoginPage"));
const SetupPasswordPage = lazy(
  () => import("@/features/auth/pages/SetupPasswordPage"),
);
const ForgotPasswordPage = lazy(
  () => import("@/features/auth/pages/ForgotPasswordPage"),
);
const ResetPasswordPage = lazy(
  () => import("@/features/auth/pages/ResetPasswordPage"),
);
const PublicLandingPage = lazy(
  () => import("@/pages/shared/PublicLandingPage"),
);
const ProfileSettingsPage = lazy(
  () => import("@/pages/shared/ProfileSettingsPage"),
);
const NotificationCenterPage = lazy(
  () => import("@/pages/shared/NotificationCenterPage"),
);
const ExperienceHubPage = lazy(
  () => import("@/pages/shared/ExperienceHubPage"),
);
const WeeklyTimetablePage = lazy(
  () => import("@/features/sessions/pages/WeeklyTimetablePage"),
);
const AdminDashboardPage = lazy(
  () => import("@/features/admin/pages/AdminDashboardPage"),
);
const UserManagementPage = lazy(
  () => import("@/features/admin/pages/UserManagementPage"),
);
const BulkImportUsersPage = lazy(
  () => import("@/features/admin/pages/BulkImportUsersPage"),
);
const SystemConfigurationPage = lazy(
  () => import("@/features/admin/pages/SystemConfigurationPage"),
);
const AuditLogPage = lazy(() => import("@/features/admin/pages/AuditLogPage"));
const MaintenanceSchedulePage = lazy(
  () => import("@/features/admin/pages/MaintenanceSchedulePage"),
);
const SystemMonitoringPage = lazy(
  () => import("@/features/admin/pages/SystemMonitoringPage"),
);
const AdminAcademicAssistantReportPage = lazy(
  () => import("@/features/admin/pages/AdminAcademicAssistantReportPage"),
);
const AdminAiReportsPage = lazy(
  () => import("@/features/admin/pages/AdminAiReportsPage"),
);
const AdminAiFeatureReportPage = lazy(
  () => import("@/features/admin/pages/AdminAiFeatureReportPage"),
);
const CoordinatorDashboardPage = lazy(
  () => import("@/features/coordinator/pages/CoordinatorDashboardPage"),
);
const MonitoringWorkspacePage = lazy(
  () => import("@/features/role-monitoring/pages/MonitoringWorkspacePage"),
);
const ProgramsPage = lazy(
  () => import("@/features/coordinator/pages/ProgramsPage"),
);
const AcademicRouteRedirectPage = lazy(
  () => import("@/features/coordinator/pages/AcademicRouteRedirectPage"),
);
const CoursesPage = lazy(
  () => import("@/features/coordinator/pages/CoursesPage"),
);
const ClassesPage = lazy(
  () => import("@/features/coordinator/pages/ClassesPage"),
);
const EnrollmentPage = lazy(
  () => import("@/features/coordinator/pages/EnrollmentPage"),
);
const MentorDashboardPage = lazy(
  () => import("@/features/mentor/pages/MentorDashboardPage"),
);
const MyClassesPage = lazy(
  () => import("@/features/mentor/pages/MyClassesPage"),
);
const TeachingWorkspacePage = lazy(
  () => import("@/features/mentor/pages/TeachingWorkspacePage"),
);
const ClassAttendanceHistoryPage = lazy(
  () => import("@/features/mentor/pages/ClassAttendanceHistoryPage"),
);
const SessionDetailPage = lazy(
  () => import("@/features/mentor/pages/SessionDetailPage"),
);
const AttendanceRouteRedirectPage = lazy(
  () => import("@/features/mentor/pages/AttendanceRouteRedirectPage"),
);
const MaterialsPage = lazy(() => import("@/pages/shared/MaterialLibraryPage"));
const AssignmentsPage = lazy(
  () => import("@/features/mentor/pages/AssignmentsPage"),
);
const GradingPage = lazy(() => import("@/features/mentor/pages/GradingPage"));
function StudentCourseworkRedirect({ grades = false }: { grades?: boolean }) {
  const [params] = useSearchParams();
  const raw = params.get("classId");
  const id = Number(raw);
  return (
    <Navigate
      to={
        raw && /^\d+$/.test(raw) && Number.isSafeInteger(id) && id > 0
          ? `/student/classes/${id}?tab=${grades ? "grades" : "tasks"}`
          : "/student/courses"
      }
      replace
    />
  );
}

const StudentClassEntryPage = lazy(
  () => import("@/features/student/pages/ClassEntryPage"),
);
const StudentSessionWorkspacePage = lazy(
  () => import("@/features/student/pages/SessionWorkspacePage"),
);
const ExerciseEditorPage = lazy(
  () => import("@/features/mentor/pages/ExerciseEditorPage"),
);
const ExercisePage = lazy(
  () => import("@/features/student/pages/ExercisePage"),
);
const StudentDashboardPage = lazy(
  () => import("@/features/student/pages/StudentDashboardPage"),
);
const PondPage = lazy(() => import("@/features/student/pond/PondPage"));
const PondLeaderboardPage = lazy(
  () => import("@/features/student/pond/PondLeaderboardPage"),
);
const StudentGamesPage = lazy(
  () => import("@/features/student/games/StudentGamesPage"),
);
const StudentArcadePlayPage = lazy(
  () => import("@/features/student/games/StudentArcadePlayPage"),
);
const VocabHubPage = lazy(
  () => import("@/features/student/vocab/VocabHubPage"),
);
const VocabLessonPage = lazy(
  () => import("@/features/student/vocab/VocabLessonPage"),
);
const VocabNotebookPage = lazy(
  () => import("@/features/student/vocab/VocabNotebookPage"),
);
const HopeSchoolDashboardPage = lazy(
  () => import("@/features/hope-school/pages/HopeSchoolDashboardPage"),
);
const HopeSchoolStudentsPage = lazy(
  () => import("@/features/hope-school/pages/HopeSchoolStudentsPage"),
);
const HopeSchoolClassesPage = lazy(
  () => import("@/features/hope-school/pages/HopeSchoolClassesPage"),
);
const AdminClassWorkspacePage = lazy(
  () => import("@/features/admin/pages/AdminClassWorkspacePage"),
);
const HopeClassWorkspacePage = lazy(
  () => import("@/features/hope-school/pages/HopeClassWorkspacePage"),
);
const StudentImportPage = lazy(
  () => import("@/features/hope-school/pages/StudentImportPage"),
);
const ImportHistoryPage = lazy(
  () => import("@/features/hope-school/pages/ImportHistoryPage"),
);
const ImportBatchDetailPage = lazy(
  () => import("@/features/hope-school/pages/ImportBatchDetailPage"),
);
const CoordinatorImportReviewPage = lazy(
  () => import("@/features/coordinator/pages/ImportReviewPage"),
);
const CoordinatorImportReviewDetailPage = lazy(
  () => import("@/features/coordinator/pages/ImportReviewDetailPage"),
);
const AdminImportReviewPage = lazy(
  () => import("@/features/admin/pages/ImportReviewPage"),
);
const AdminImportReviewDetailPage = lazy(
  () => import("@/features/admin/pages/ImportReviewDetailPage"),
);
const MyCoursesPage = lazy(
  () => import("@/features/student/pages/MyCoursesPage"),
);
const AssignmentDetailPage = lazy(
  () => import("@/features/student/pages/AssignmentDetailPage"),
);
const GradeFeedbackPage = lazy(
  () => import("@/features/student/pages/GradeFeedbackPage"),
);
const AdaptivePlacementPage = lazy(
  () => import("@/features/student/placement/pages/AdaptivePlacementPage"),
);
const ProficiencyProfilePage = lazy(
  () => import("@/features/student/proficiency/pages/ProficiencyProfilePage"),
);
const SelfStudyPage = lazy(
  () => import("@/features/student/self-study/pages/SelfStudyPage"),
);
const AssessmentsManagementPage = lazy(() =>
  import(
    "@/features/coordinator/assessments/pages/AssessmentsManagementPage"
  ).then(({ AssessmentsManagementPage: page }) => ({ default: page })),
);
const AssessmentDetailPage = lazy(() =>
  import("@/features/coordinator/assessments/pages/AssessmentDetailPage").then(
    ({ AssessmentDetailPage: page }) => ({ default: page }),
  ),
);
const PlacementResultsPage = lazy(() =>
  import("@/features/coordinator/assessments/pages/PlacementResultsPage").then(
    ({ PlacementResultsPage: page }) => ({ default: page }),
  ),
);

const roles: Record<string, UserRole[]> = {
  admin: ["Admin"],
  coordinator: ["Coordinator"],
  mentor: ["Mentor"],
  student: ["Student"],
  hopeSchool: ["HopeSchoolRepresentative"],
  hopeSchoolStudents: ["HopeSchoolRepresentative", "Coordinator", "Admin"],
  academicManagers: ["Admin", "Coordinator"],
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: 30_000,
    },
    mutations: { retry: false },
  },
});
const Shell = ({ children, view }: { children: ReactNode; view: string }) => {
  const isContained =
    view === "coordinator-classes" ||
    view === "admin-academic-classes" ||
    view === "admin-class-workspace" ||
    view === "mentor-teaching-workspace" ||
    view === "student-class-workspace" ||
    view === "hope-school-class" ||
    view === "hope-school-class-session" ||
    view === "coordinator-content-editor" ||
    view === "coordinator-assessments" ||
    view === "coordinator-placement-results" ||
    view === "coordinator-assessment-detail";
  // coordinator-classes is a full-viewport 2-column workspace — no max-width centering
  const isFullBleed =
    view === "mentor-teaching-workspace" ||
    view === "coordinator-classes" ||
    view === "admin-academic-classes" ||
    view === "admin-class-workspace" ||
    view === "student-class-workspace" ||
    view === "hope-school-class" ||
    view === "hope-school-class-session" ||
    view === "coordinator-content-editor" ||
    view === "coordinator-assessments" ||
    view === "coordinator-placement-results" ||
    view === "coordinator-assessment-detail";

  const { role } = useAuth();
  // Admin defaults to the sidebar layout; every role can switch between sidebar and header.
  const usesAdminLayout =
    view.startsWith("admin-") ||
    (role === "Admin" && view.startsWith("shared-"));
  const [navLayout] = useNavLayout(usesAdminLayout ? "sidebar" : "header");
  const Layout =
    usesAdminLayout && navLayout === "sidebar" ? AdminLayout : AppShell;

  return (
    <StudentPondGate>
      <Layout containedContent={isContained}>
        <div
          className={
            isFullBleed
              ? "relative isolate h-full min-h-0 w-full max-w-none [&>*]:w-full [&>*]:max-w-none [&>*]:h-full"
              : "relative isolate mx-auto w-full max-w-[1480px] [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-[1480px]"
          }
          data-view={view}
        >
          {children}
        </div>
      </Layout>
    </StudentPondGate>
  );
};
const Guarded = ({
  allow,
  view,
  children,
}: {
  allow: UserRole[];
  view: string;
  children: ReactNode;
}) => (
  <ProtectedRoute roles={allow}>
    <Shell view={view}>{children}</Shell>
  </ProtectedRoute>
);

/** The Hub scrolls naturally with the browser window (matching Overview & Proficiency);
 * full-screen interactive workspaces (?category=roleplay | listening) keep containedContent. */
const StudentLearningShell = ({ children }: { children: ReactNode }) => {
  const [params] = useSearchParams();
  const category = params.get("category");
  const isWorkspace = category === "roleplay" || category === "listening";
  return <AppShell containedContent={isWorkspace}>{children}</AppShell>;
};

/** The assistant report lives at `/admin/ai-reports/academic-assistant`; old links keep their period and page. */
const AdminAssistantReportRedirect = () => {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  next.delete("tab");
  const query = next.toString();
  return (
    <Navigate
      to={`/admin/ai-reports/academic-assistant${query ? `?${query}` : ""}`}
      replace
    />
  );
};

/** The monitoring page lost its assistant tab: `?tab=assistant` links go to the AI reports area. */
const AdminMonitoringRoute = () => {
  const [params] = useSearchParams();
  if (params.get("tab") === "assistant")
    return <AdminAssistantReportRedirect />;
  return (
    <Guarded allow={roles.admin} view="admin-monitoring">
      <SystemMonitoringPage />
    </Guarded>
  );
};

/** `<Navigate>` does not interpolate `:id`, so legacy batch links resolve the param here. */
const HopeImportBatchRedirect = () => {
  const { id } = useParams();
  const target =
    id && /^\d+$/.test(id)
      ? `/hope-school-rep/import/history/${id}`
      : "/hope-school-rep/import/history";
  return <Navigate to={target} replace />;
};

/** Redirect legacy /admin/classes/:classId to /admin/academic/classes/:classId/students */
/** Legacy /admin/users/:userId/edit opens the edit modal on the user list. */
const AdminUserEditRedirect = () => {
  const { userId } = useParams();
  const valid = userId && /^\d+$/.test(userId) && Number(userId) > 0;
  return (
    <Navigate
      to={valid ? `/admin/users?edit=${userId}` : "/admin/users"}
      replace
    />
  );
};

const AdminClassRedirect = () => {
  const { classId } = useParams();
  const valid = classId && /^\d+$/.test(classId) && Number(classId) > 0;
  return (
    <Navigate
      to={
        valid
          ? `/admin/academic/classes/${classId}/students`
          : "/admin/academic/classes"
      }
      replace
    />
  );
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/welcome" replace />} />
      <Route path="/welcome" element={<PublicLandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/setup-password" element={<SetupPasswordPage />} />
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route
        path="/first-login"
        element={
          <UnavailableState
            title="Profile setup is unavailable"
            description="Sign in to continue with your existing account."
          />
        }
      />
      <Route
        path="/unauthorized"
        element={<RoleAwareErrorPage kind="forbidden" />}
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <Shell view="shared-profile">
              <ProfileSettingsPage />
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <Shell view="shared-notifications">
              <NotificationCenterPage />
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <Guarded allow={roles.admin} view="admin-overview">
            <AdminDashboardPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/users"
        element={
          <Guarded allow={roles.admin} view="admin-users">
            <UserManagementPage />
          </Guarded>
        }
      />
      {/* Legacy form URLs: creating and editing users happen in modals on the list. */}
      <Route
        path="/admin/users/new"
        element={<Navigate to="/admin/users?create=true" replace />}
      />
      <Route
        path="/admin/users/:userId/edit"
        element={
          <ProtectedRoute roles={roles.admin}>
            <AdminUserEditRedirect />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/users/import"
        element={
          <Guarded allow={roles.admin} view="admin-user-import">
            <BulkImportUsersPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/classes/:classId"
        element={
          <ProtectedRoute roles={roles.admin}>
            <AdminClassRedirect />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/academic"
        element={<Navigate to="/admin/academic/programs" replace />}
      />
      <Route
        path="/admin/academic/programs"
        element={
          <Guarded allow={roles.admin} view="admin-academic-programs">
            <AcademicRoutesProvider base="/admin/academic">
              <ProgramsPage />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      <Route
        path="/admin/academic/programs/:programId"
        element={
          <Guarded allow={roles.admin} view="admin-academic-programs">
            <AcademicRoutesProvider base="/admin/academic">
              <ProgramsPage />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      <Route
        path="/admin/academic/programs/:programId/courses"
        element={
          <Guarded allow={roles.admin} view="admin-academic-program-detail">
            <AcademicRoutesProvider base="/admin/academic">
              <AcademicRouteRedirectPage section="courses" />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      <Route
        path="/admin/academic/courses"
        element={
          <Guarded allow={roles.admin} view="admin-academic-courses">
            <AcademicRoutesProvider base="/admin/academic">
              <CoursesPage />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      <Route
        path="/admin/academic/courses/:courseId"
        element={
          <Guarded allow={roles.admin} view="admin-academic-courses">
            <AcademicRoutesProvider base="/admin/academic">
              <CoursesPage />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      <Route
        path="/admin/academic/courses/:courseId/classes"
        element={
          <Guarded allow={roles.admin} view="admin-academic-course-detail">
            <AcademicRoutesProvider base="/admin/academic">
              <AcademicRouteRedirectPage section="classes" />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      <Route
        path="/admin/academic/classes"
        element={
          <Guarded allow={roles.admin} view="admin-academic-classes">
            <AcademicRoutesProvider base="/admin/academic">
              <ClassesPage />
            </AcademicRoutesProvider>
          </Guarded>
        }
      />
      {[
        "/admin/academic/classes/:classId",
        "/admin/academic/classes/:classId/sessions",
        "/admin/academic/classes/:classId/sessions/:sessionId",
        "/admin/academic/classes/:classId/settings",
        "/admin/academic/classes/:classId/setup",
        "/admin/academic/classes/:classId/schedule",
        "/admin/academic/classes/:classId/mentor",
        "/admin/academic/classes/:classId/students",
      ].map((path) => (
        <Route
          key={path}
          path={path}
          element={
            <Guarded allow={roles.admin} view="admin-class-workspace">
              <AcademicRoutesProvider base="/admin/academic">
                <AdminClassWorkspacePage />
              </AcademicRoutesProvider>
            </Guarded>
          }
        />
      ))}
      <Route
        path="/admin/academic/enrollment"
        element={<Navigate to="/admin/academic/classes" replace />}
      />
      <Route
        path="/admin/config"
        element={
          <Guarded allow={roles.admin} view="admin-config">
            <SystemConfigurationPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/import-reviews"
        element={
          <Guarded allow={roles.admin} view="admin-import-reviews">
            <AdminImportReviewPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/import-reviews/:id"
        element={
          <Guarded allow={roles.admin} view="admin-import-review-detail">
            <AdminImportReviewDetailPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/timetable"
        element={
          <Guarded allow={roles.admin} view="admin-timetable">
            <WeeklyTimetablePage role="Admin" />
          </Guarded>
        }
      />
      <Route path="/admin/monitoring" element={<AdminMonitoringRoute />} />
      <Route
        path="/admin/audit"
        element={
          <Guarded allow={roles.admin} view="admin-audit">
            <AuditLogPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/maintenance"
        element={
          <Guarded allow={roles.admin} view="admin-maintenance">
            <MaintenanceSchedulePage />
          </Guarded>
        }
      />
      <Route
        path="/admin/ai-assistant"
        element={<AdminAssistantReportRedirect />}
      />
      <Route
        path="/admin/ai-reports"
        element={
          <Guarded allow={roles.admin} view="admin-ai-reports">
            <AdminAiReportsPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/ai-reports/academic-assistant"
        element={
          <Guarded allow={roles.admin} view="admin-ai-assistant">
            <AdminAcademicAssistantReportPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/ai-reports/:feature"
        element={
          <Guarded allow={roles.admin} view="admin-ai-feature-report">
            <AdminAiFeatureReportPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-overview">
            <CoordinatorDashboardPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/monitoring/:tab?"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-monitoring">
            <MonitoringWorkspacePage audience="coordinator" />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/task-monitoring"
        element={<Navigate to="/coordinator/monitoring" replace />}
      />
      <Route
        path="/coordinator/programs"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-programs">
            <ProgramsPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/materials"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-materials">
            <MaterialsPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/structure"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-structure">
            <AcademicRouteRedirectPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/programs/:programId"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-programs">
            <ProgramsPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/programs/:programId/courses"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-program-detail">
            <AcademicRouteRedirectPage section="courses" />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/courses"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-courses">
            <CoursesPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/courses/:courseId"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-courses">
            <CoursesPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/courses/:courseId/classes"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-course-detail">
            <AcademicRouteRedirectPage section="classes" />
          </Guarded>
        }
      />
      {[
        "/coordinator/classes",
        "/coordinator/classes/:classId",
        "/coordinator/classes/:classId/sessions",
        "/coordinator/classes/:classId/settings",
        "/coordinator/classes/:classId/setup",
        "/coordinator/classes/:classId/schedule",
        "/coordinator/classes/:classId/mentor",
        "/coordinator/classes/:classId/students",
      ].map((path) => (
        <Route
          key={path}
          path={path}
          element={
            <Guarded allow={roles.coordinator} view="coordinator-classes">
              <ClassesPage />
            </Guarded>
          }
        />
      ))}
      <Route
        path="/coordinator/enrollment"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-enrollment">
            <EnrollmentPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/import-reviews"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-import-reviews">
            <CoordinatorImportReviewPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/import-reviews/:id"
        element={
          <Guarded
            allow={roles.coordinator}
            view="coordinator-import-review-detail"
          >
            <CoordinatorImportReviewDetailPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/sessions"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-sessions">
            <WeeklyTimetablePage role="Coordinator" />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/assessments"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-assessments">
            <AssessmentsManagementPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/question-bank/ai/:runId"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-content-editor">
            <AiQuestionWorkspacePage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/question-bank/sets/new"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-content-editor">
            <QuestionSetEditorPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/question-bank/sets/:entryId"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-content-editor">
            <QuestionSetEditorPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/question-bank"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-assessments">
            <AssessmentsManagementPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/assessments/results"
        element={
          <Guarded
            allow={roles.coordinator}
            view="coordinator-placement-results"
          >
            <PlacementResultsPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/assessments/:assessmentId"
        element={
          <Guarded
            allow={roles.coordinator}
            view="coordinator-assessment-detail"
          >
            <AssessmentDetailPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/timetable"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-sessions">
            <Navigate to="/coordinator/sessions" replace />
          </Guarded>
        }
      />
      <Route
        path="/mentor"
        element={
          <Guarded allow={roles.mentor} view="mentor-overview">
            <MentorDashboardPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/monitoring/:tab?"
        element={
          <Guarded allow={roles.mentor} view="mentor-monitoring">
            <MonitoringWorkspacePage audience="mentor" />
          </Guarded>
        }
      />
      <Route
        path="/mentor/task-monitoring"
        element={<Navigate to="/mentor/monitoring" replace />}
      />
      <Route
        path="/mentor/classes"
        element={
          <Guarded allow={roles.mentor} view="mentor-classes">
            <MyClassesPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/classes/:classId/sessions/:sessionId?"
        element={
          <Guarded allow={roles.mentor} view="mentor-teaching-workspace">
            <TeachingWorkspacePage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/classes/:classId"
        element={
          <Guarded allow={roles.mentor} view="mentor-teaching-workspace">
            <TeachingWorkspacePage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/classes/:classId/attendance-history"
        element={
          <Guarded allow={roles.mentor} view="mentor-attendance-history">
            <ClassAttendanceHistoryPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/exercise-library"
        element={
          <Guarded allow={roles.mentor} view="mentor-assignments">
            <Navigate to="/mentor/assignments" replace />
          </Guarded>
        }
      />
      <Route
        path="/mentor/session/:sessionId?"
        element={
          <Guarded allow={roles.mentor} view="mentor-session">
            <SessionDetailPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/attendance"
        element={
          <Guarded allow={roles.mentor} view="mentor-classes">
            <Navigate to="/mentor/classes" replace />
          </Guarded>
        }
      />
      <Route
        path="/mentor/attendance/:sessionId"
        element={
          <Guarded allow={roles.mentor} view="mentor-teaching-workspace">
            <AttendanceRouteRedirectPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/materials"
        element={
          <Guarded allow={roles.mentor} view="mentor-materials">
            <MaterialsPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/assignments"
        element={
          <Guarded allow={roles.mentor} view="mentor-assignments">
            <AssignmentsPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/assignments/:assignmentId/exercise"
        element={
          <Guarded allow={roles.mentor} view="mentor-assignments">
            <ExerciseEditorPage />
          </Guarded>
        }
      />
      <Route
        path="/student/assignments/:assignmentId/exercise"
        element={
          <Guarded allow={roles.student} view="student-assignment-detail">
            <ExercisePage mode="summary" />
          </Guarded>
        }
      />
      <Route
        path="/student/assignments/:assignmentId/exercise/review"
        element={
          <Guarded allow={roles.student} view="student-assignment-detail">
            <ExercisePage mode="review" />
          </Guarded>
        }
      />
      <Route
        path="/mentor/grading"
        element={
          <Guarded allow={roles.mentor} view="mentor-grading">
            <GradingPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/timetable"
        element={
          <Guarded allow={roles.mentor} view="mentor-timetable">
            <WeeklyTimetablePage role="Mentor" />
          </Guarded>
        }
      />
      <Route
        path="/mentor/meet"
        element={
          <Guarded allow={roles.mentor} view="mentor-meet">
            <ExperienceHubPage mode="meet" />
          </Guarded>
        }
      />
      <Route
        path="/student"
        element={
          <Guarded allow={roles.student} view="student-overview">
            <StudentDashboardPage />
          </Guarded>
        }
      />
      <Route
        path="/student/task-monitoring"
        element={<Navigate to="/student" replace />}
      />
      <Route
        path="/student/pond"
        element={
          <Guarded allow={roles.student} view="student-pond">
            <PondPage />
          </Guarded>
        }
      />
      <Route
        path="/student/pond/leaderboard"
        element={
          <Guarded allow={roles.student} view="student-pond-leaderboard">
            <PondLeaderboardPage />
          </Guarded>
        }
      />
      <Route
        path="/student/games"
        element={
          <Guarded allow={roles.student} view="student-games">
            <StudentGamesPage />
          </Guarded>
        }
      />
      <Route
        path="/student/games/arcade"
        element={
          <Guarded allow={roles.student} view="student-arcade-play">
            <StudentArcadePlayPage />
          </Guarded>
        }
      />
      <Route
        path="/student/vocab"
        element={
          <Guarded allow={roles.student} view="student-vocab">
            <VocabHubPage />
          </Guarded>
        }
      />
      <Route
        path="/student/vocab/notebook"
        element={
          <Guarded allow={roles.student} view="student-vocab-notebook">
            <VocabNotebookPage />
          </Guarded>
        }
      />
      <Route
        path="/student/vocab/:list/:lesson"
        element={
          <Guarded allow={roles.student} view="student-vocab-lesson">
            <VocabLessonPage />
          </Guarded>
        }
      />
      <Route
        path="/student/courses"
        element={
          <Guarded allow={roles.student} view="student-courses">
            <MyCoursesPage />
          </Guarded>
        }
      />
      <Route
        path="/student/learning-profile"
        element={<Navigate to="/student/proficiency" replace />}
      />
      <Route
        path="/student/proficiency"
        element={
          <Guarded allow={roles.student} view="student-proficiency">
            <ProficiencyProfilePage />
          </Guarded>
        }
      />
      <Route
        path="/student/placement"
        element={<Navigate to="/student/learning" replace />}
      />
      <Route
        path="/student/placement/adaptive/:attemptId"
        element={
          <Guarded allow={roles.student} view="student-placement-adaptive">
            <AdaptivePlacementPage />
          </Guarded>
        }
      />
      <Route
        path="/student/sessions"
        element={
          <Guarded allow={roles.student} view="student-timetable">
            <Navigate to="/student/timetable" replace />
          </Guarded>
        }
      />
      <Route
        path="/student/attendance"
        element={
          <Guarded allow={roles.student} view="student-courses">
            <MyCoursesPage />
          </Guarded>
        }
      />
      <Route
        path="/student/classes/:classId"
        element={
          <Guarded allow={roles.student} view="student-class-entry">
            <StudentClassEntryPage />
          </Guarded>
        }
      />
      <Route
        path="/student/classes/:classId/sessions/:sessionId"
        element={
          <Guarded allow={roles.student} view="student-class-workspace">
            <StudentSessionWorkspacePage />
          </Guarded>
        }
      />
      <Route
        path="/student/timetable"
        element={
          <Guarded allow={roles.student} view="student-timetable">
            <WeeklyTimetablePage role="Student" />
          </Guarded>
        }
      />
      <Route
        path="/student/assignments"
        element={
          <Guarded allow={roles.student} view="student-assignments">
            <StudentCourseworkRedirect />
          </Guarded>
        }
      />
      <Route
        path="/student/assignments/:assignmentId"
        element={
          <Guarded allow={roles.student} view="student-assignment-detail">
            <AssignmentDetailPage />
          </Guarded>
        }
      />
      <Route
        path="/student/grades"
        element={
          <Guarded allow={roles.student} view="student-grades">
            <StudentCourseworkRedirect grades />
          </Guarded>
        }
      />
      <Route
        path="/student/grades/:assignmentId"
        element={
          <Guarded allow={roles.student} view="student-grade-feedback">
            <GradeFeedbackPage />
          </Guarded>
        }
      />
      <Route
        path="/student/assignments/:assignmentId/grade-feedback"
        element={
          <Guarded allow={roles.student} view="student-grade-feedback">
            <GradeFeedbackPage />
          </Guarded>
        }
      />
      <Route
        path="/student/ai/dictation"
        element={<Navigate to="/student/games" replace />}
      />
      <Route
        path="/student/ai/dictation/:deckId"
        element={
          <Guarded allow={roles.student} view="student-dictation-arena">
            <DictationGameArenaPage />
          </Guarded>
        }
      />
      <Route
        path="/student/learning/dictation"
        element={<Navigate to="/student/games" replace />}
      />
      <Route
        path="/student/learning/dictation/:deckId"
        element={
          <Guarded allow={roles.student} view="student-dictation-arena">
            <DictationGameArenaPage />
          </Guarded>
        }
      />
      <Route
        path="/student/learning"
        element={
          <ProtectedRoute roles={roles.student}>
            <StudentLearningShell>
              <AiPracticePage />
            </StudentLearningShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/student/self-study"
        element={
          <ProtectedRoute roles={roles.student}>
            <AppShell containedContent>
              <SelfStudyPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/student/assessments"
        element={
          <Guarded allow={roles.student} view="student-assessments">
            <UnavailableState title="Assessments are unavailable" />
          </Guarded>
        }
      />
      <Route
        path="/student/wallet"
        element={
          <Guarded allow={roles.student} view="student-wallet">
            <UnavailableState title="Payments are unavailable" />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school">
            <HopeSchoolDashboardPage />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/monitoring/:tab?"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-monitoring">
            <MonitoringWorkspacePage audience="hopeSchool" />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/task-monitoring"
        element={<Navigate to="/hope-school-rep/monitoring" replace />}
      />
      <Route
        path="/hope-school-rep/students"
        element={
          <Guarded allow={roles.hopeSchoolStudents} view="hope-school-students">
            <HopeSchoolStudentsPage />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/classes"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-classes">
            <HopeSchoolClassesPage />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/classes/:classId"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-class">
            <HopeClassWorkspacePage />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/classes/:classId/sessions/:sessionId"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-class-session">
            <HopeClassWorkspacePage />
          </Guarded>
        }
      />
      {/* Programs and Reports were folded into Classes; old links keep working. */}
      <Route
        path="/hope-school-rep/programs"
        element={<Navigate to="/hope-school-rep/classes" replace />}
      />
      <Route
        path="/hope-school-rep/reports"
        element={<Navigate to="/hope-school-rep/classes" replace />}
      />
      <Route
        path="/hope-school-rep/import"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-import">
            <StudentImportPage />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/import/history"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-import-history">
            <ImportHistoryPage />
          </Guarded>
        }
      />
      <Route
        path="/hope-school-rep/import/history/:id"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school-import-detail">
            <ImportBatchDetailPage />
          </Guarded>
        }
      />
      {/* Aliases supporting legacy /hope-school and /hope-school-representative paths */}
      <Route
        path="/hope-school"
        element={<Navigate to="/hope-school-rep" replace />}
      />
      <Route
        path="/hope-school/students"
        element={<Navigate to="/hope-school-rep/students" replace />}
      />
      <Route
        path="/hope-school/programs"
        element={<Navigate to="/hope-school-rep/classes" replace />}
      />
      <Route
        path="/hope-school/import"
        element={<Navigate to="/hope-school-rep/import" replace />}
      />
      <Route
        path="/hope-school/import/history"
        element={<Navigate to="/hope-school-rep/import/history" replace />}
      />
      <Route
        path="/hope-school/import/history/:id"
        element={<HopeImportBatchRedirect />}
      />
      {/* Review-result notifications already stored with this path. */}
      <Route
        path="/hope-school/import-history/:id"
        element={<HopeImportBatchRedirect />}
      />
      <Route
        path="/hope-school-representative"
        element={<Navigate to="/hope-school-rep" replace />}
      />
      <Route
        path="/hope-school-representative/students"
        element={<Navigate to="/hope-school-rep/students" replace />}
      />
      <Route
        path="/hope-school-representative/programs"
        element={<Navigate to="/hope-school-rep/classes" replace />}
      />
      <Route
        path="/hope-school-representative/import"
        element={<Navigate to="/hope-school-rep/import" replace />}
      />
      <Route
        path="/hope-school-representative/import/history"
        element={<Navigate to="/hope-school-rep/import/history" replace />}
      />
      <Route
        path="/hope-school-representative/import/history/:id"
        element={<HopeImportBatchRedirect />}
      />
      <Route
        path="*"
        element={<RoleAwareErrorPage kind="notFound" />}
      />
    </Routes>
  );
}

function RoleAwareErrorPage({ kind }: { kind: "notFound" | "forbidden" }) {
  const { user } = useAuth();
  const home = user ? getDefaultRouteForRole(user.role) : "/welcome";
  return <SystemErrorPage kind={kind} homeHref={home} />;
}

function UiPreferenceScopeSync() {
  const { user, isRestoring } = useAuth();
  const userId = user?.id ?? null;
  const uiTheme = user?.uiTheme ?? null;
  const navLayout = user?.navLayout ?? null;
  useEffect(() => {
    if (isRestoring) return;
    setPreferenceUserScope(
      userId,
      userId === null ? null : { uiTheme, navLayout },
    );
  }, [userId, uiTheme, navLayout, isRestoring]);
  return null;
}

export default function App({
  initialSession,
  restore = true,
}: {
  initialSession?: AuthSession | null;
  restore?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <QueryClientProvider client={queryClient}>
      <ServerConnectionBanner />
      <MaintenanceNoticeBanner />
      <AuthProvider initialSession={initialSession} restore={restore}>
        <ClassAssistantStateProvider>
          <PhinDockProvider>
            <UiPreferenceScopeSync />
            <PondLoginReward />
            <ScrollToHash />
            <Suspense
              fallback={<LoadingState label={t("states.loadingPage")} />}
            >
              <AppRoutes />
            </Suspense>
          </PhinDockProvider>
        </ClassAssistantStateProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
