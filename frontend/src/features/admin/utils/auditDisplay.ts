/**
 * Human-friendly display mapping for the audit trail.
 * Raw values (User.StatusChanged, ::1) are dev jargon — these helpers turn them
 * into phrases a non-technical admin can read. Everything stays in English to
 * match the admin section language.
 */

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'User.Created': 'Create account',
  'User.Updated': 'Update info',
  'User.RoleChanged': 'Change role',
  'User.StatusChanged': 'Change status',
}

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  User: 'Account',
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
 * entries wrap as stacked rows instead of a single hard-to-scan line.
 * Segments look like `Key: value` separated by spaces; quoted values may
 * contain spaces, so split only on a space that starts a new `Key:` token.
 */
export function splitAuditDetails(details?: string | null): string[] {
  const formatted = formatAuditDetails(details)
  if (formatted === '—') return ['—']
  return formatted
    .split(/ (?=[A-Z][A-Za-z]*:)/)
    .map((line) => line.trim())
    .filter(Boolean)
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
