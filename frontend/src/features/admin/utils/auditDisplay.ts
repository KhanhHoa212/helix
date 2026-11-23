/**
 * Human-friendly display mapping for the audit trail.
 * Supports bilingual display (EN / VI) through the admin translation namespace.
 */

import { i18n } from "@/shared/i18n/config";

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "User.Created": "Create account",
  "User.Updated": "Update account",
  "User.RoleChanged": "Change role",
  "User.StatusChanged": "Change status",
  "User.BulkImported": "Bulk import accounts",
  "User.ActivationResent": "Resend activation",
  "Attendance.Recorded": "Record attendance",
  "Course.AttendanceLimitChanged": "Change attendance limit",
  "Enrollment.Transferred": "Transfer student",
  "Enrollment.Dropped": "Remove student from class",
  "User.GoogleUnlinked": "Unlink Google account",
  "StudentImport.Reviewed": "Review import batch rows",
  "Attendance.SheetSaved": "Save attendance sheet",
  "Assignment.Created": "Create assignment",
  "Assignment.StatusChanged": "Change assignment status",
  "Assignment.DeadlineChanged": "Change assignment deadline",
  "Assignment.Deleted": "Delete assignment",
  "Grade.Graded": "Grade submission",
  "Grade.Returned": "Return grade to student",
  "SubmissionAiFeedback.Approved": "Approve AI feedback",
  "Material.Deleted": "Delete material",
  "Catalog.DetailLabelChanged": "Change question label",
  "LearningEvidence.PlacementBackfilled": "Backfill placement evidence",
  "LearningState.Rebuilt": "Rebuild learning state",
  "StudentImport.EnrolledToClass": "Enroll students into class",
  "StudentImport.Submitted": "Submit import",
  "StudentImport.Approved": "Approve import",
  "StudentImport.Rejected": "Reject import",
  "StudentImport.Cancelled": "Cancel import",
  "Program.Created": "Create program",
  "Program.Updated": "Update program",
  "Program.Archived": "Archive program",
  "Program.Restored": "Restore program",
  "Program.Deleted": "Delete program",
  "Program.Duplicated": "Duplicate program",
  "Course.Created": "Create course",
  "Course.Updated": "Update course",
  "Course.Archived": "Archive course",
  "Course.Restored": "Restore course",
  "Course.Deleted": "Delete course",
  "Course.Duplicated": "Duplicate course",
  "Class.Created": "Create class",
  "Class.Updated": "Update class",
  "Class.Archived": "Archive class",
  "Class.Deleted": "Delete class",
  "Class.Duplicated": "Duplicate class",
  "Class.MentorAssigned": "Assign mentor",
  "Class.MentorRemoved": "Remove mentor",
  "Class.SessionsGenerated": "Generate sessions",
  "Class.TimetableRebuilt": "Rebuild class timetable",
  "Session.Created": "Create session",
  "Session.Rescheduled": "Reschedule session",
  "Session.Cancelled": "Cancel session",
  "Session.Completed": "Complete session",
  "Audit.Exported": "Export report",
};

export const AUDIT_ACTION_KEYS: Record<string, string> = {
  "User.Created": "audit.actions.userCreated",
  "User.Updated": "audit.actions.userUpdated",
  "User.RoleChanged": "audit.actions.userRoleChanged",
  "User.StatusChanged": "audit.actions.userStatusChanged",
  "User.BulkImported": "audit.actions.userBulkImported",
  "User.ActivationResent": "audit.actions.userActivationResent",
  "Attendance.Recorded": "audit.actions.attendanceRecorded",
  "Course.AttendanceLimitChanged": "audit.actions.attendanceLimitChanged",
  "Enrollment.Transferred": "audit.actions.enrollmentTransferred",
  "Enrollment.Dropped": "audit.actions.enrollmentDropped",
  "User.GoogleUnlinked": "audit.actions.userGoogleUnlinked",
  "StudentImport.Reviewed": "audit.actions.studentImportReviewed",
  "Attendance.SheetSaved": "audit.actions.attendanceSheetSaved",
  "Assignment.Created": "audit.actions.assignmentCreated",
  "Assignment.StatusChanged": "audit.actions.assignmentStatusChanged",
  "Assignment.DeadlineChanged": "audit.actions.assignmentDeadlineChanged",
  "Assignment.Deleted": "audit.actions.assignmentDeleted",
  "Grade.Graded": "audit.actions.gradeGraded",
  "Grade.Returned": "audit.actions.gradeReturned",
  "SubmissionAiFeedback.Approved": "audit.actions.submissionAiFeedbackApproved",
  "Material.Deleted": "audit.actions.materialDeleted",
  "Catalog.DetailLabelChanged": "audit.actions.catalogDetailLabelChanged",
  "LearningEvidence.PlacementBackfilled":
    "audit.actions.learningEvidenceBackfilled",
  "LearningState.Rebuilt": "audit.actions.learningStateRebuilt",
  "StudentImport.EnrolledToClass": "audit.actions.studentImportEnrolled",
  "StudentImport.Submitted": "audit.actions.studentImportSubmitted",
  "StudentImport.Approved": "audit.actions.studentImportApproved",
  "StudentImport.Rejected": "audit.actions.studentImportRejected",
  "StudentImport.Cancelled": "audit.actions.studentImportCancelled",
  "Program.Created": "audit.actions.programCreated",
  "Program.Updated": "audit.actions.programUpdated",
  "Program.Archived": "audit.actions.programArchived",
  "Program.Restored": "audit.actions.programRestored",
  "Program.Deleted": "audit.actions.programDeleted",
  "Program.Duplicated": "audit.actions.programDuplicated",
  "Course.Created": "audit.actions.courseCreated",
  "Course.Updated": "audit.actions.courseUpdated",
  "Course.Archived": "audit.actions.courseArchived",
  "Course.Restored": "audit.actions.courseRestored",
  "Course.Deleted": "audit.actions.courseDeleted",
  "Course.Duplicated": "audit.actions.courseDuplicated",
  "Class.Created": "audit.actions.classCreated",
  "Class.Updated": "audit.actions.classUpdated",
  "Class.Archived": "audit.actions.classArchived",
  "Class.Deleted": "audit.actions.classDeleted",
  "Class.Duplicated": "audit.actions.classDuplicated",
  "Class.MentorAssigned": "audit.actions.classMentorAssigned",
  "Class.MentorRemoved": "audit.actions.classMentorRemoved",
  "Class.SessionsGenerated": "audit.actions.classSessionsGenerated",
  "Class.TimetableRebuilt": "audit.actions.classTimetableRebuilt",
  "Session.Created": "audit.actions.sessionCreated",
  "Session.Rescheduled": "audit.actions.sessionRescheduled",
  "Session.Cancelled": "audit.actions.sessionCancelled",
  "Session.Completed": "audit.actions.sessionCompleted",
  "Audit.Exported": "audit.actions.auditExported",
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  User: "Account",
  UserBatch: "Import",
  ImportBatch: "Import batch",
  Program: "Program",
  Class: "Class",
  Course: "Course",
  Attendance: "Attendance",
  Session: "Session",
  AuditExport: "Report",
  Material: "Material",
  Submission: "Submission",
  Question: "Question",
  AssessmentAttempt: "Assessment attempt",
  Student: "Student",
};

export const AUDIT_ENTITY_KEYS: Record<string, string> = {
  User: "audit.entities.user",
  UserBatch: "audit.entities.userBatch",
  ImportBatch: "audit.entities.importBatch",
  Program: "audit.entities.program",
  Class: "audit.entities.class",
  Course: "audit.entities.course",
  Attendance: "audit.entities.attendance",
  Session: "audit.entities.session",
  AuditExport: "audit.entities.auditExport",
  Material: "audit.entities.material",
  Submission: "audit.entities.submission",
  Question: "audit.entities.question",
  AssessmentAttempt: "audit.entities.assessmentAttempt",
  Student: "audit.entities.student",
};

const translateDynamic = i18n.t as (
  key: string,
  options?: Record<string, unknown>,
) => string;

export function formatAuditAction(action: string): string {
  const key = AUDIT_ACTION_KEYS[action];
  if (key) {
    try {
      const translated = translateDynamic(`admin:${key}`);
      if (
        translated &&
        typeof translated === "string" &&
        translated !== key &&
        translated !== `admin:${key}`
      ) {
        return translated;
      }
    } catch {
      // Fallback to static dictionary
    }
  }
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function formatAuditEntity(
  entityType?: string | null,
  entityId?: string | null,
): string {
  if (!entityType) return "—";
  const key = AUDIT_ENTITY_KEYS[entityType];
  let type = AUDIT_ENTITY_LABELS[entityType] ?? entityType;
  if (key) {
    try {
      const translated = translateDynamic(`admin:${key}`);
      if (
        translated &&
        typeof translated === "string" &&
        translated !== key &&
        translated !== `admin:${key}`
      ) {
        type = translated;
      }
    } catch {
      // Fallback
    }
  }
  return entityId ? `${type} #${entityId}` : type;
}

export function formatAuditDetails(details?: string | null): string {
  if (!details) return "—";
  // Cosmetic only: arrow reads better than ASCII in tables.
  return details.replace(/ -> /g, " → ");
}

/**
 * Splits a details string into one line per changed field so long audit
 * entries render as stacked rows instead of a single hard-to-scan line.
 * Backend joins changes with newlines, older rows use `; ` or plain spaces,
 * so split on all three — a `Key:` token always starts a new segment.
 */
export function splitAuditDetails(details?: string | null): string[] {
  const formatted = formatAuditDetails(details);
  if (formatted === "—") return ["—"];
  const lines = formatted
    .split(/\r?\n/)
    .flatMap((part) => part.split(/;\s*/))
    .flatMap((part) => part.split(/ (?=[A-Z][A-Za-z]*:)/))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.length > 0 ? lines : ["—"];
}

export function formatAuditIp(ip?: string | null): string {
  if (!ip) return "—";
  // Loopback means the admin worked directly on the server machine.
  if (ip === "::1" || ip === "127.0.0.1") {
    try {
      const translated = translateDynamic("admin:audit.localhost");
      if (translated && typeof translated === "string") return translated;
    } catch {
      // Fallback
    }
    return "Localhost (server)";
  }
  return ip;
}

export function formatAuditActor(
  actorName?: string | null,
  actorUserId?: number | null,
): string {
  if (actorName) return actorName;
  if (actorUserId) {
    try {
      const translated = translateDynamic("admin:audit.actorUser", {
        id: actorUserId,
      });
      if (translated && typeof translated === "string") return translated;
    } catch {
      // Fallback
    }
    return `User #${actorUserId}`;
  }
  try {
    const translated = translateDynamic("admin:audit.actorSystem");
    if (translated && typeof translated === "string") return translated;
  } catch {
    // Fallback
  }
  return "System";
}
