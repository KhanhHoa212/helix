/**
 * Admin feature
 *
 * Domain: System Administrator — user management, system metrics, audit logs, security
 */

export { default as AdminDashboardPage } from './pages/AdminDashboardPage'
export { default as UserManagementPage } from './pages/UserManagementPage'
export { default as AuditLogPage } from './pages/AuditLogPage'
export * from './types'
export { usersApi } from './api/usersApi'
export { auditApi } from './api/auditApi'
export { useUsers, useCreateUser, useSetUserStatus, useChangeUserRole, useUpdateUser, useUserSummary, getAdminApiErrorMessage, ADMIN_USERS_QUERY_KEY } from './hooks/useUsers'
export { useAuditLogs, ADMIN_AUDIT_LOGS_QUERY_KEY } from './hooks/useAuditLogs'
export { EditUserModal, type UpdateUserFormData } from './components/EditUserModal'
export { UserFormModal, type CreateUserFormData } from './components/UserFormModal'
export { RoleSelectDropdown } from './components/RoleSelectDropdown'
export { StatusSelectDropdown } from './components/StatusSelectDropdown'
export { RoleFilterDropdown } from './components/RoleFilterDropdown'
export { StatusFilterDropdown } from './components/StatusFilterDropdown'
export { FilterDropdown, type FilterDropdownOption, type FilterDropdownProps } from './components/FilterDropdown'
export { UserRoleBadge, UserStatusBadge } from './components/UserBadges'
export { AuditActionBadge } from './components/AuditActionBadge'
export { AuditMetricCards } from './components/AuditMetricCards'
export { AuditDetailsModal } from './components/AuditDetailsModal'
export { AuditFormattedDetails } from './components/AuditFormattedDetails'
export { formatAuditAction, formatAuditEntity, formatAuditDetails, formatAuditIp, formatAuditActor, splitAuditDetails, AUDIT_ACTION_LABELS, AUDIT_ENTITY_LABELS } from './utils/auditDisplay'
export { getPageNumbers } from './utils/pagination'
