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

