/**
 * Admin — User Management types.
 * Mirror backend contract (UsersController + UserDto).
 * Backend serializes enums as strings via JsonStringEnumConverter (BR-06: role from server JWT).
 */

export type UserRole = 'Admin' | 'Coordinator' | 'Mentor' | 'Student' | 'HopeSchoolRepresentative'

export type UserStatus = 'Active' | 'Inactive' | 'Pending'

export interface UserDto {
  id: number
  fullName: string
  email: string
  phone?: string | null
  role: UserRole
  status: UserStatus
  avatarUrl?: string | null
  createdAt: string
  updatedAt: string
}

export interface GetUsersParams {
  role?: UserRole
  status?: UserStatus
  searchTerm?: string
  createdFrom?: string
  createdTo?: string
  pageNumber?: number
  pageSize?: number
}

export interface CreateUserRequest {
  fullName: string
  email: string
  password: string
  role: UserRole
  phone?: string | null
}

export interface SetUserStatusRequest {
  status: UserStatus
}

export interface ChangeUserRoleRequest {
  role: UserRole
}

export interface UpdateUserRequest {
  fullName: string
  phone?: string | null
  role: UserRole
  status: UserStatus
}

/**
 * Audit trail types.
 * Mirror backend contract (AuditLogsController + AuditLogDto).
 * The trail is append-only (BR-42): this feature is read-only by design.
 */

export interface AuditLogDto {
  id: number
  action: string
  entityType?: string | null
  entityId?: string | null
  entityName?: string | null
  entityEmail?: string | null
  actorUserId?: number | null
  actorName?: string | null
  actorEmail?: string | null
  details?: string | null
  ipAddress?: string | null
  createdAt: string
}

export interface GetAuditLogsParams {
  actorUserId?: number
  action?: string
  entityType?: string
  from?: string
  to?: string
  pageNumber?: number
  pageSize?: number
}

/** Actions currently emitted by IAuditableCommand opt-ins (grows with new features). */
export const AUDIT_ACTIONS = [
  'User.Created',
  'User.Updated',
  'User.RoleChanged',
  'User.StatusChanged',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]


export const USER_ROLES: UserRole[] = [
  'Admin',
  'Coordinator',
  'Mentor',
  'Student',
  'HopeSchoolRepresentative',
]

export const USER_STATUSES: UserStatus[] = ['Active', 'Inactive', 'Pending']

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  Admin: 'Administrator',
  Coordinator: 'Coordinator',
  Mentor: 'Mentor',
  Student: 'Student',
  HopeSchoolRepresentative: 'Hope School Rep',
}

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  Active: 'Active',
  Inactive: 'Inactive',
  Pending: 'Pending',
}

