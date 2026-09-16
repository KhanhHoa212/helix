/**
 * Admin feature
 *
 * Domain: System Administrator — user management, system metrics, audit logs, security
 */

export { default as AdminDashboardPage } from './pages/AdminDashboardPage'
export { default as UserManagementPage } from './pages/users/UserManagementPage'
export { default as AuditLogPage } from './pages/audit/AuditLogPage'
export * from './types'
export { usersApi } from './api/usersApi'
export { auditApi } from './api/auditApi'
export { useUsers, useCreateUser, useSetUserStatus, useChangeUserRole, useUpdateUser } from './hooks/useUsers'
export { useAuditLogs } from './hooks/useAuditLogs'
