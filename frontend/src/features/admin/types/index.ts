import type { UserRole, UserStatus } from "@/features/auth/types";
import type { PaginationParams } from "@/shared/types/api";
import type { ImportAccountStatus } from "@/components/common/ImportWizard/types";

export type { UserRole, UserStatus };

export interface User {
  id: number;
  fullName: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  status: UserStatus;
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  /** A Google identity is bound to the account (the identity itself is never exposed). */
  googleLinked?: boolean;
}

export interface UserListParams extends PaginationParams {
  searchTerm?: string;
  role?: UserRole | "";
  status?: UserStatus | "";
  createdFrom?: string;
  createdTo?: string;
}

export interface UserSummary {
  totalUsers: number;
  activeUsers: number;
  pendingUsers: number;
  inactiveUsers: number;
  adminCount: number;
  coordinatorCount: number;
  mentorCount: number;
  studentCount: number;
  hopeSchoolRepresentativeCount: number;
}

export interface CreateUserInput {
  fullName: string;
  email: string;
  password?: string | null;
  role: UserRole;
  phone?: string | null;
}

export interface UpdateUserInput {
  fullName: string;
  phone?: string | null;
  role: UserRole;
  status: UserStatus;
  /** `updatedAt` of the account version the form was opened on (optimistic concurrency). */
  expectedUpdatedAt: string;
}

export interface AuditLog {
  id: number;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  entityName?: string | null;
  entityEmail?: string | null;
  actorUserId?: number | null;
  actorName?: string | null;
  actorEmail?: string | null;
  details?: string | null;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AuditLogParams extends PaginationParams {
  actorUserId?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  searchTerm?: string;
  /** Leave out successful and failed sign-ins (the overview feed shows changes only). */
  excludeSignIns?: boolean;
}

export const USER_ROLES: UserRole[] = [
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
  "HopeSchoolRepresentative",
];

export const USER_STATUSES: UserStatus[] = ["Active", "Inactive", "Pending"];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  Admin: "Administrator",
  Coordinator: "Coordinator",
  Mentor: "Mentor",
  Student: "Student",
  HopeSchoolRepresentative: "Hope School Rep",
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  Active: "Active",
  Inactive: "Inactive",
  Pending: "Pending",
};

export type UserDto = User;

export interface GetUsersParams extends PaginationParams {
  role?: UserRole;
  status?: UserStatus;
  searchTerm?: string;
  createdFrom?: string;
  createdTo?: string;
}

export interface CreateUserRequest {
  fullName: string;
  email: string;
  password?: string | null;
  role: UserRole;
  phone?: string | null;
}

export interface UpdateUserRequest {
  fullName: string;
  phone?: string | null;
  role: UserRole;
  status: UserStatus;
  expectedUpdatedAt: string;
}

export interface SetUserStatusRequest {
  status: UserStatus;
}

export type AuditLogDto = AuditLog;

export interface GetAuditLogsParams extends PaginationParams {
  actorUserId?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  searchTerm?: string;
  /** Leave out successful and failed sign-ins. */
  excludeSignIns?: boolean;
}

export type AuditArchiveStatus =
  | "Exporting"
  | "Deleting"
  | "Completed"
  | "Failed";

/** One archived month of audit entries (storage key is never exposed). */
export interface AuditLogArchive {
  id: number;
  /** "yyyy-MM" in Vietnam time. */
  period: string;
  periodStart: string;
  periodEnd: string;
  status: AuditArchiveStatus;
  rowCount: number | null;
  byteSize: number | null;
  completedAt: string | null;
}

export type AuditAction =
  | "User.Created"
  | "User.Updated"
  | "User.RoleChanged"
  | "User.StatusChanged"
  | "User.BulkImported"
  | "User.ActivationResent"
  | "Attendance.Recorded"
  | "Course.AttendanceLimitChanged"
  | "Enrollment.Transferred"
  | "Enrollment.Dropped"
  | "User.GoogleUnlinked"
  | "StudentImport.Reviewed"
  | "Attendance.SheetSaved"
  | "Attendance.LegacyReviewRequired"
  | "HopeSchoolReport.SharingChanged"
  | "Assignment.Created"
  | "Assignment.StatusChanged"
  | "Assignment.DeadlineChanged"
  | "Assignment.Deleted"
  | "Grade.Graded"
  | "Grade.Returned"
  | "SubmissionAiFeedback.Approved"
  | "SubmissionAiFeedback.ReEvaluationRequested"
  | "Material.Deleted"
  | "Catalog.DetailLabelChanged"
  | "Catalog.StudentReportsResolved"
  | "LearningEvidence.PlacementBackfilled"
  | "LearningState.Rebuilt"
  | "StudentImport.EnrolledToClass"
  | "StudentImport.Submitted"
  | "StudentImport.Approved"
  | "StudentImport.Rejected"
  | "StudentImport.Cancelled"
  | "Program.Created"
  | "Program.Updated"
  | "Program.Archived"
  | "Program.Restored"
  | "Program.Deleted"
  | "Program.DeletedWithContents"
  | "Program.Duplicated"
  | "Course.Created"
  | "Course.Updated"
  | "Course.Archived"
  | "Course.Restored"
  | "Course.Deleted"
  | "Course.DeletedWithContents"
  | "Course.Duplicated"
  | "Class.Created"
  | "Class.Updated"
  | "Class.Archived"
  | "Class.Deleted"
  | "Class.DeletedWithContents"
  | "Class.Duplicated"
  | "Class.MentorAssigned"
  | "Class.MentorRemoved"
  | "Class.SessionsGenerated"
  | "Class.TimetableRebuilt"
  | "ClassAssistant.ConversationDeleted"
  | "Session.Created"
  | "Session.Rescheduled"
  | "Session.Cancelled"
  | "Session.Completed"
  | "Audit.Exported"
  | "Audit.Archived"
  | "Audit.ArchiveDownloaded"
  | "Account.ProfileUpdated"
  | "Account.AvatarUpdated"
  | "Account.AvatarRemoved"
  | "Account.PasswordChanged"
  | "Account.PasswordSet"
  | "Account.OtherSessionsEnded"
  | "Account.Activated"
  | "Auth.LoginFailed"
  | "Auth.LoginSucceeded"
  | "Auth.RefreshTokenReuse"
  | "Auth.AccountLocked"
  | "Auth.PasswordReset"
  | "Assessment.Deleted";

export interface AuditActionGroup {
  label: string;
  actions: AuditAction[];
}

export const AUDIT_ACTION_GROUPS: AuditActionGroup[] = [
  {
    label: "Accounts & access",
    actions: [
      "User.Created",
      "User.Updated",
      "User.RoleChanged",
      "User.StatusChanged",
      "User.ActivationResent",
      "User.BulkImported",
      "User.GoogleUnlinked",
      "Account.ProfileUpdated",
      "Account.AvatarUpdated",
      "Account.AvatarRemoved",
      "Account.PasswordChanged",
      "Account.PasswordSet",
      "Account.OtherSessionsEnded",
      "Account.Activated",
      "Auth.LoginFailed",
      "Auth.LoginSucceeded",
      "Auth.RefreshTokenReuse",
      "Auth.AccountLocked",
      "Auth.PasswordReset",
    ],
  },
  {
    label: "Academic structure",
    actions: [
      "Program.Created",
      "Program.Updated",
      "Program.Archived",
      "Program.Restored",
      "Program.Deleted",
      "Program.DeletedWithContents",
      "Program.Duplicated",
      "Course.Created",
      "Course.Updated",
      "Course.Archived",
      "Course.Restored",
      "Course.Deleted",
      "Course.DeletedWithContents",
      "Course.Duplicated",
    ],
  },
  {
    label: "Classes & enrollment",
    actions: [
      "Class.Created",
      "Class.Updated",
      "Class.Archived",
      "Class.Deleted",
      "Class.DeletedWithContents",
      "Class.Duplicated",
      "Class.MentorAssigned",
      "Class.MentorRemoved",
      "Class.SessionsGenerated",
      "Class.TimetableRebuilt",
      "ClassAssistant.ConversationDeleted",
      "Enrollment.Transferred",
      "Enrollment.Dropped",
    ],
  },
  {
    label: "Attendance & sessions",
    actions: [
      "Attendance.Recorded",
      "Course.AttendanceLimitChanged",
      "Session.Created",
      "Session.Rescheduled",
      "Session.Cancelled",
      "Session.Completed",
      "Attendance.SheetSaved",
      "Attendance.LegacyReviewRequired",
    ],
  },
  {
    label: "Student imports",
    actions: [
      "StudentImport.Submitted",
      "StudentImport.Approved",
      "StudentImport.Rejected",
      "StudentImport.Cancelled",
      "StudentImport.EnrolledToClass",
      "StudentImport.Reviewed",
      "HopeSchoolReport.SharingChanged",
    ],
  },
  {
    label: "Teaching & grading",
    actions: [
      "Assignment.Created",
      "Assignment.StatusChanged",
      "Assignment.DeadlineChanged",
      "Assignment.Deleted",
      "Grade.Graded",
      "Grade.Returned",
      "SubmissionAiFeedback.Approved",
      "SubmissionAiFeedback.ReEvaluationRequested",
      "Material.Deleted",
      "Assessment.Deleted",
    ],
  },
  {
    label: "System",
    actions: [
      "Audit.Exported",
      "Audit.Archived",
      "Audit.ArchiveDownloaded",
      "Catalog.DetailLabelChanged",
      "Catalog.StudentReportsResolved",
      "LearningEvidence.PlacementBackfilled",
      "LearningState.Rebuilt",
    ],
  },
];

export const AUDIT_ACTIONS: AuditAction[] = AUDIT_ACTION_GROUPS.flatMap(
  (group) => group.actions,
);

export interface ExportAuditLogsParams {
  actorUserId?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  searchTerm?: string;
  excludeSignIns?: boolean;
  format?: ExportFileFormat;
}

export type ExportFileFormat = "csv" | "xlsx";

export interface ImportRowError {
  field: string;
  message: string;
}

export interface ImportRowPreview {
  rowNumber: number;
  fullName: string;
  email: string;
  phone?: string | null;
  isValid: boolean;
  errors: ImportRowError[];
  /** Set when a class was chosen: what the import will do with this account. */
  accountStatus?: ImportAccountStatus | null;
}

export interface BulkImportValidationResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  rows: ImportRowPreview[];
}

export interface BulkImportRowInput {
  fullName: string;
  email: string;
  phone?: string | null;
}

export interface BulkImportCreatedUser {
  id: number;
  fullName: string;
  email: string;
}

export interface BulkImportResult {
  /** New accounts created. */
  createdCount: number;
  /** Rows skipped: already in the class or a deactivated account. */
  skippedCount: number;
  /** Existing student accounts added to the class. */
  enrolledExistingCount?: number;
  createdUsers: BulkImportCreatedUser[];
  classId?: number | null;
  className?: string | null;
  enrolledCount?: number | null;
  classCapacity?: number | null;
}

export type AdminClassStatus =
  | "Upcoming"
  | "InProgress"
  | "Completed"
  | "Archived";

export interface ClassLookupClass {
  id: number;
  name: string;
  code: string;
  capacity: number;
  enrolledCount: number;
  status: AdminClassStatus;
  startDate?: string | null;
  endDate?: string | null;
}

export interface ClassLookupCourse {
  id: number;
  name: string;
  classes: ClassLookupClass[];
}

export type AdminProgramStatus = "Draft" | "Active" | "Completed" | "Archived";

export interface ClassLookupProgram {
  id: number;
  name: string;
  status: AdminProgramStatus;
  courses: ClassLookupCourse[];
}

export interface ResendActivationResult {
  userId: number;
  email: string;
  activationTokenExpiresAt: string;
  emailSent: boolean;
}
