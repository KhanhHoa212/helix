import type { UserRole, UserStatus } from "@/features/auth/types";
import type { PaginationParams } from "@/shared/types/api";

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
}

export interface SetUserStatusRequest {
  status: UserStatus;
}

export interface ChangeUserRoleRequest {
  role: UserRole;
}

export type AuditLogDto = AuditLog;

export interface GetAuditLogsParams extends PaginationParams {
  actorUserId?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  searchTerm?: string;
}

export type AuditAction =
  | "User.Created"
  | "User.Updated"
  | "User.RoleChanged"
  | "User.StatusChanged";
export const AUDIT_ACTIONS: AuditAction[] = [
  "User.Created",
  "User.Updated",
  "User.RoleChanged",
  "User.StatusChanged",
];

export interface ExportAuditLogsParams {
  actorUserId?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  searchTerm?: string;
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
  createdCount: number;
  skippedCount: number;
  createdUsers: BulkImportCreatedUser[];
}

export interface ResendActivationResult {
  userId: number;
  email: string;
  activationTokenExpiresAt: string;
  emailSent: boolean;
}
