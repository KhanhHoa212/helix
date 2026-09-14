import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./layouts/AppShell";
import { AuthProvider } from "./features/auth/AuthContext";
import ProtectedRoute from "./features/auth/ProtectedRoute";
import { UnauthorizedState, UnavailableState } from "./components/AsyncStates";
import LoginPage from "./pages/shared/LoginPage";
import PublicLandingPage from "./pages/shared/PublicLandingPage";
import ProfileSettingsPage from "./pages/shared/ProfileSettingsPage";
import NotificationCenterPage from "./pages/shared/NotificationCenterPage";
import ExperienceHubPage from "./pages/shared/ExperienceHubPage";
import WeeklyTimetablePage from "./pages/shared/WeeklyTimetablePage";
import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import UserManagementPage from "./pages/admin/UserManagementPage";
import CreateEditUserPage from "./pages/admin/CreateEditUserPage";
import BulkImportUsersPage from "./pages/admin/BulkImportUsersPage";
import SystemConfigurationPage from "./pages/admin/SystemConfigurationPage";
import AuditLogPage from "./pages/admin/AuditLogPage";
import CoordinatorDashboardPage from "./pages/coordinator/CoordinatorDashboardPage";
import ProgramsPage from "./pages/coordinator/ProgramsPage";
import ProgramDetailPage from "./pages/coordinator/ProgramDetailPage";
import CoursesPage from "./pages/coordinator/CoursesPage";
import ClassesPage from "./pages/coordinator/ClassesPage";
import EnrollmentPage from "./pages/coordinator/EnrollmentPage";
import MentorDashboardPage from "./pages/mentor/MentorDashboardPage";
import MyClassesPage from "./pages/mentor/MyClassesPage";
import ClassDetailPage from "./pages/mentor/ClassDetailPage";
import SessionDetailPage from "./pages/mentor/SessionDetailPage";
import AttendancePage from "./pages/mentor/AttendancePage";
import MaterialsPage from "./pages/mentor/MaterialsPage";
import AssignmentsPage from "./pages/mentor/AssignmentsPage";
import GradingPage from "./pages/mentor/GradingPage";
import StudentDashboardPage from "./pages/student/StudentDashboardPage";
import MyCoursesPage from "./pages/student/MyCoursesPage";
import SessionsPage from "./pages/student/SessionsPage";
import AssignmentListPage from "./pages/student/AssignmentListPage";
import AssignmentDetailPage from "./pages/student/AssignmentDetailPage";
import GradeFeedbackPage from "./pages/student/GradeFeedbackPage";
import LearningProfilePage from "./pages/student/LearningProfilePage";

const roles = {
  admin: ["Admin"],
  coordinator: ["Coordinator"],
  mentor: ["Mentor"],
  student: ["Student"],
  hopeSchool: ["HopeSchoolRepresentative"],
};
const Shell = ({ children, view }) => (
  <AppShell>
    <div className={`route-canvas route-canvas--${view}`}>{children}</div>
  </AppShell>
);
const Guarded = ({ allow, view, children }) => (
  <ProtectedRoute roles={allow}>
    <Shell view={view}>{children}</Shell>
  </ProtectedRoute>
);

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/welcome" replace />} />
      <Route path="/welcome" element={<PublicLandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/forgot-password"
        element={
          <UnavailableState
            title="Password recovery is unavailable"
            description="No password-recovery service is currently provided."
          />
        }
      />
      <Route
        path="/first-login"
        element={
          <UnavailableState
            title="Profile setup is unavailable"
            description="Sign in to continue with your existing account."
          />
        }
      />
      <Route path="/unauthorized" element={<UnauthorizedState />} />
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
      <Route
        path="/admin/users/new"
        element={
          <Guarded allow={roles.admin} view="admin-user-form">
            <CreateEditUserPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/users/:userId/edit"
        element={
          <Guarded allow={roles.admin} view="admin-user-form">
            <CreateEditUserPage />
          </Guarded>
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
        path="/admin/config"
        element={
          <Guarded allow={roles.admin} view="admin-config">
            <SystemConfigurationPage />
          </Guarded>
        }
      />
      <Route
        path="/admin/timetable"
        element={
          <Guarded allow={roles.admin} view="admin-timetable">
            <UnavailableState
              title="System schedule is unavailable"
              description="No administrator session-query endpoint is currently provided."
            />
          </Guarded>
        }
      />
      <Route
        path="/admin/audit"
        element={
          <Guarded allow={roles.admin} view="admin-audit">
            <AuditLogPage />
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
        path="/coordinator/programs"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-programs">
            <ProgramsPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/programs/:programId"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-program-detail">
            <ProgramDetailPage />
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
        path="/coordinator/classes"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-classes">
            <ClassesPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/enrollment"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-enrollment">
            <EnrollmentPage />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/sessions"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-timetable">
            <WeeklyTimetablePage role="Coordinator" />
          </Guarded>
        }
      />
      <Route
        path="/coordinator/timetable"
        element={
          <Guarded allow={roles.coordinator} view="coordinator-timetable">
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
        path="/mentor/classes"
        element={
          <Guarded allow={roles.mentor} view="mentor-classes">
            <MyClassesPage />
          </Guarded>
        }
      />
      <Route
        path="/mentor/classes/:classId"
        element={
          <Guarded allow={roles.mentor} view="mentor-class-detail">
            <ClassDetailPage />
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
        path="/mentor/attendance/:sessionId?"
        element={
          <Guarded allow={roles.mentor} view="mentor-attendance">
            <AttendancePage />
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
            <ExperienceHubPage mode="meet" unavailable />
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
        path="/student/courses"
        element={
          <Guarded allow={roles.student} view="student-courses">
            <MyCoursesPage />
          </Guarded>
        }
      />
      <Route
        path="/student/learning-profile"
        element={
          <Guarded allow={roles.student} view="student-profile">
            <LearningProfilePage />
          </Guarded>
        }
      />
      <Route
        path="/student/sessions"
        element={
          <Guarded allow={roles.student} view="student-sessions">
            <SessionsPage />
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
            <AssignmentListPage />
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
        path="/student/grades/:assignmentId"
        element={
          <Guarded allow={roles.student} view="student-grade-feedback">
            <GradeFeedbackPage />
          </Guarded>
        }
      />
      <Route
        path="/student/ai/*"
        element={
          <Guarded allow={roles.student} view="student-ai">
            <UnavailableState title="AI Practice is unavailable" />
          </Guarded>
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
        path="/hope-school"
        element={
          <Guarded allow={roles.hopeSchool} view="hope-school">
            <UnavailableState
              title="Hope School workspace"
              description="No representative workflow is currently exposed by the server."
            />
          </Guarded>
        }
      />
      <Route
        path="*"
        element={
          <UnavailableState
            title="Page not found"
            description="The page you requested does not exist."
          />
        }
      />
    </Routes>
  );
}

export default function App({ initialSession, restore = true }) {
  return (
    <AuthProvider initialSession={initialSession} restore={restore}>
      <AppRoutes />
    </AuthProvider>
  );
}
