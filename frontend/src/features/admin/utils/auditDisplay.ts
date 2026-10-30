/**
 * Human-friendly display mapping for the audit trail.
 * Supports bilingual display (EN / VI) through the admin translation namespace.
 */

import { i18n } from "@/shared/i18n/config";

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
};

export const AUDIT_ACTION_KEYS: Record<string, string> = {
  'User.Created': 'audit.actions.userCreated',
  'User.Updated': 'audit.actions.userUpdated',
  'User.RoleChanged': 'audit.actions.userRoleChanged',
  'User.StatusChanged': 'audit.actions.userStatusChanged',
  'User.BulkImported': 'audit.actions.userBulkImported',
  'User.ActivationResent': 'audit.actions.userActivationResent',
  'Attendance.Recorded': 'audit.actions.attendanceRecorded',
  'Course.AttendanceLimitChanged': 'audit.actions.attendanceLimitChanged',
  'Enrollment.Transferred': 'audit.actions.enrollmentTransferred',
  'StudentImport.EnrolledToClass': 'audit.actions.studentImportEnrolled',
  'StudentImport.Submitted': 'audit.actions.studentImportSubmitted',
  'StudentImport.Approved': 'audit.actions.studentImportApproved',
  'StudentImport.Rejected': 'audit.actions.studentImportRejected',
  'StudentImport.Cancelled': 'audit.actions.studentImportCancelled',
  'Class.TimetableRebuilt': 'audit.actions.classTimetableRebuilt',
  'Session.Cancelled': 'audit.actions.sessionCancelled',
  'Session.Completed': 'audit.actions.sessionCompleted',
  'Audit.Exported': 'audit.actions.auditExported',
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  User: 'Account',
  UserBatch: 'Import',
  ImportBatch: 'Import batch',
  Class: 'Class',
  Course: 'Course',
  Attendance: 'Attendance',
  Session: 'Session',
  AuditExport: 'Report',
};

export const AUDIT_ENTITY_KEYS: Record<string, string> = {
  User: 'audit.entities.user',
  UserBatch: 'audit.entities.userBatch',
  ImportBatch: 'audit.entities.importBatch',
  Class: 'audit.entities.class',
  Course: 'audit.entities.course',
  Attendance: 'audit.entities.attendance',
  Session: 'audit.entities.session',
  AuditExport: 'audit.entities.auditExport',
};

const translateDynamic = i18n.t as (key: string, options?: Record<string, unknown>) => string;

export function formatAuditAction(action: string): string {
  const key = AUDIT_ACTION_KEYS[action];
  if (key) {
    try {
      const translated = translateDynamic(`admin:${key}`);
      if (translated && typeof translated === 'string' && translated !== key && translated !== `admin:${key}`) {
        return translated;
      }
    } catch {
      // Fallback to static dictionary
    }
  }
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function formatAuditEntity(entityType?: string | null, entityId?: string | null): string {
  if (!entityType) return '—';
  const key = AUDIT_ENTITY_KEYS[entityType];
  let type = AUDIT_ENTITY_LABELS[entityType] ?? entityType;
  if (key) {
    try {
      const translated = translateDynamic(`admin:${key}`);
      if (translated && typeof translated === 'string' && translated !== key && translated !== `admin:${key}`) {
        type = translated;
      }
    } catch {
      // Fallback
    }
  }
  return entityId ? `${type} #${entityId}` : type;
}

export function formatAuditDetails(details?: string | null): string {
  if (!details) return '—';
  // Cosmetic only: arrow reads better than ASCII in tables.
  return details.replace(/ -> /g, ' → ');
}

/**
 * Splits a details string into one line per changed field so long audit
 * entries render as stacked rows instead of a single hard-to-scan line.
 * Backend joins changes with newlines, older rows use `; ` or plain spaces,
 * so split on all three — a `Key:` token always starts a new segment.
 */
export function splitAuditDetails(details?: string | null): string[] {
  const formatted = formatAuditDetails(details);
  if (formatted === '—') return ['—'];
  const lines = formatted
    .split(/\r?\n/)
    .flatMap((part) => part.split(/;\s*/))
    .flatMap((part) => part.split(/ (?=[A-Z][A-Za-z]*:)/))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.length > 0 ? lines : ['—'];
}

export function formatAuditIp(ip?: string | null): string {
  if (!ip) return '—';
  // Loopback means the admin worked directly on the server machine.
  if (ip === '::1' || ip === '127.0.0.1') {
    try {
      const translated = translateDynamic('admin:audit.localhost');
      if (translated && typeof translated === 'string') return translated;
    } catch {
      // Fallback
    }
    return 'Localhost (server)';
  }
  return ip;
}

export function formatAuditActor(actorName?: string | null, actorUserId?: number | null): string {
  if (actorName) return actorName;
  if (actorUserId) {
    try {
      const translated = translateDynamic('admin:audit.actorUser', { id: actorUserId });
      if (translated && typeof translated === 'string') return translated;
    } catch {
      // Fallback
    }
    return `User #${actorUserId}`;
  }
  try {
    const translated = translateDynamic('admin:audit.actorSystem');
    if (translated && typeof translated === 'string') return translated;
  } catch {
    // Fallback
  }
  return 'System';
}
