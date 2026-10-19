/**
 * Human-friendly display mapping for the audit trail.
 * Raw values (User.StatusChanged, ::1) are dev jargon — these helpers turn them
 * into phrases a non-technical admin can read. Everything stays in English to
 * match the admin section language.
 */

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'User.Created': 'Create account',
  'User.Updated': 'Update account',
  'User.RoleChanged': 'Change role',
  'User.StatusChanged': 'Change status',
  'User.BulkImported': 'Bulk import accounts',
  'User.ActivationResent': 'Resend activation',
  'Attendance.Recorded': 'Record attendance',
  'Course.AttendanceLimitChanged': 'Change attendance limit',
  'Enrollment.Transferred': 'Transfer student',
  'StudentImport.EnrolledToClass': 'Enroll students into class',
  'StudentImport.Submitted': 'Submit import',
  'StudentImport.Approved': 'Approve import',
  'StudentImport.Rejected': 'Reject import',
  'StudentImport.Cancelled': 'Cancel import',
  'Class.TimetableRebuilt': 'Rebuild class timetable',
  'Session.Cancelled': 'Cancel session',
  'Session.Completed': 'Complete session',
  'Audit.Exported': 'Export report',
}

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  User: 'Account',
  UserBatch: 'Import',
  ImportBatch: 'Import batch',
  Class: 'Class',
  Course: 'Course',
  Attendance: 'Attendance',
  Session: 'Session',
  AuditExport: 'Report',
}

export function formatAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action
}

export function formatAuditEntity(entityType?: string | null, entityId?: string | null): string {
  const type = entityType ? (AUDIT_ENTITY_LABELS[entityType] ?? entityType) : '—'
  return entityId ? `${type} #${entityId}` : type
}

export function formatAuditDetails(details?: string | null): string {
  if (!details) return '—'
  // Cosmetic only: arrow reads better than ASCII in tables.
  return details.replace(/ -> /g, ' → ')
}

/**
 * Splits a details string into one line per changed field so long audit
 * entries render as stacked rows instead of a single hard-to-scan line.
 * Backend joins changes with newlines, older rows use `; ` or plain spaces,
 * so split on all three — a `Key:` token always starts a new segment.
 */
export function splitAuditDetails(details?: string | null): string[] {
  const formatted = formatAuditDetails(details)
  if (formatted === '—') return ['—']
  const lines = formatted
    .split(/\r?\n/)
    .flatMap((part) => part.split(/;\s*/))
    .flatMap((part) => part.split(/ (?=[A-Z][A-Za-z]*:)/))
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  return lines.length > 0 ? lines : ['—']
}

export function formatAuditIp(ip?: string | null): string {
  if (!ip) return '—'
  // Loopback means the admin worked directly on the server machine.
  if (ip === '::1' || ip === '127.0.0.1') return 'Localhost (server)'
  return ip
}

export function formatAuditActor(actorName?: string | null, actorUserId?: number | null): string {
  if (actorName) return actorName
  if (actorUserId) return `User #${actorUserId}`
  return 'System'
}
