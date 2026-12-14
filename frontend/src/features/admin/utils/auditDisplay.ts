/**
 * Human-friendly display mapping for the audit trail.
 * Supports bilingual display (EN / VI) through the admin translation namespace.
 */

import { i18n } from "@/shared/i18n/config";

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "User.Created": "Create account",
  "User.Updated": "Update account",
  "User.RoleChanged": "Change account role",
  "User.StatusChanged": "Change account status",
  "User.BulkImported": "Bulk import students",
  "User.ActivationResent": "Resend activation email",
  "Attendance.Recorded": "Update student attendance",
  "Course.AttendanceLimitChanged": "Change maximum absences",
  "Enrollment.Transferred": "Transfer student",
  "Enrollment.Dropped": "Remove student from class",
  "User.GoogleUnlinked": "Unlink Google account",
  "StudentImport.Reviewed": "Review student list",
  "Attendance.SheetSaved": "Save attendance sheet",
  "Attendance.LegacyReviewRequired": "Legacy attendance needs review",
  "HopeSchoolReport.SharingChanged": "Change Hope School report sharing",
  "Assignment.Created": "Create assignment",
  "Assignment.StatusChanged": "Change assignment status",
  "Assignment.DeadlineChanged": "Change assignment deadline",
  "Assignment.Deleted": "Delete assignment",
  "Grade.Graded": "Grade submission",
  "Grade.Returned": "Return graded work",
  "SubmissionAiFeedback.Approved": "Approve AI feedback",
  "SubmissionAiFeedback.ReEvaluationRequested": "Request AI re-evaluation",
  "Material.Deleted": "Delete material",
  "Catalog.DetailLabelChanged": "Change question label",
  "Catalog.StudentReportsResolved": "Close student reports",
  "LearningEvidence.PlacementBackfilled": "Backfill placement test results",
  "LearningState.Rebuilt": "Recalculate learning state",
  "StudentImport.EnrolledToClass": "Enroll students into class",
  "StudentImport.Submitted": "Submit student list",
  "StudentImport.Approved": "Approve student list",
  "StudentImport.Rejected": "Reject student list",
  "StudentImport.Cancelled": "Cancel student list",
  "Program.Created": "Create program",
  "Program.Updated": "Update program",
  "Program.Archived": "Archive program",
  "Program.Restored": "Restore program",
  "Program.Deleted": "Delete program",
  "Program.DeletedWithContents": "Delete program with contents",
  "Program.Duplicated": "Duplicate program",
  "Course.Created": "Create course",
  "Course.Updated": "Update course",
  "Course.Archived": "Archive course",
  "Course.Restored": "Restore course",
  "Course.Deleted": "Delete course",
  "Course.DeletedWithContents": "Delete course with contents",
  "Course.Duplicated": "Duplicate course",
  "Class.Created": "Create class",
  "Class.Updated": "Update class",
  "Class.Archived": "Archive class",
  "Class.Deleted": "Delete class",
  "Class.DeletedWithContents": "Delete class with contents",
  "Class.Duplicated": "Duplicate class",
  "Class.MentorAssigned": "Assign mentor",
  "Class.MentorRemoved": "Remove mentor",
  "Class.SessionsGenerated": "Generate scheduled sessions",
  "Class.TimetableRebuilt": "Rebuild class timetable",
  "ClassAssistant.ConversationDeleted": "Delete AI assistant conversation",
  "Session.Created": "Create session",
  "Session.Rescheduled": "Reschedule session",
  "Session.Cancelled": "Cancel session",
  "Session.Completed": "Mark session completed",
  "Audit.Exported": "Export audit report",
  "Audit.Archived": "Archive audit log by month",
  "Audit.ArchiveDownloaded": "Download audit log archive",
  "Account.ProfileUpdated": "Update own profile",
  "Account.AvatarUpdated": "Change profile photo",
  "Account.AvatarRemoved": "Remove profile photo",
  "Account.PasswordChanged": "Change password",
  "Account.PasswordSet": "Set password",
  "Account.OtherSessionsEnded": "Sign out other devices",
  "Account.Activated": "Activate account",
  "Auth.LoginFailed": "Failed sign-in",
  "Auth.LoginSucceeded": "Successful sign-in",
  "Auth.RefreshTokenReuse": "Session token reuse detected",
  "Auth.AccountLocked": "Account locked after failed sign-ins",
  "Auth.PasswordReset": "Reset password",
  "Assessment.Deleted": "Delete assessment",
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
  "Attendance.LegacyReviewRequired":
    "audit.actions.attendanceLegacyReviewRequired",
  "HopeSchoolReport.SharingChanged":
    "audit.actions.hopeSchoolReportSharingChanged",
  "Assignment.Created": "audit.actions.assignmentCreated",
  "Assignment.StatusChanged": "audit.actions.assignmentStatusChanged",
  "Assignment.DeadlineChanged": "audit.actions.assignmentDeadlineChanged",
  "Assignment.Deleted": "audit.actions.assignmentDeleted",
  "Grade.Graded": "audit.actions.gradeGraded",
  "Grade.Returned": "audit.actions.gradeReturned",
  "SubmissionAiFeedback.Approved": "audit.actions.submissionAiFeedbackApproved",
  "SubmissionAiFeedback.ReEvaluationRequested":
    "audit.actions.submissionAiFeedbackReEvaluationRequested",
  "Material.Deleted": "audit.actions.materialDeleted",
  "Catalog.DetailLabelChanged": "audit.actions.catalogDetailLabelChanged",
  "Catalog.StudentReportsResolved":
    "audit.actions.catalogStudentReportsResolved",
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
  "Program.DeletedWithContents": "audit.actions.programDeletedWithContents",
  "Program.Duplicated": "audit.actions.programDuplicated",
  "Course.Created": "audit.actions.courseCreated",
  "Course.Updated": "audit.actions.courseUpdated",
  "Course.Archived": "audit.actions.courseArchived",
  "Course.Restored": "audit.actions.courseRestored",
  "Course.Deleted": "audit.actions.courseDeleted",
  "Course.DeletedWithContents": "audit.actions.courseDeletedWithContents",
  "Course.Duplicated": "audit.actions.courseDuplicated",
  "Class.Created": "audit.actions.classCreated",
  "Class.Updated": "audit.actions.classUpdated",
  "Class.Archived": "audit.actions.classArchived",
  "Class.Deleted": "audit.actions.classDeleted",
  "Class.DeletedWithContents": "audit.actions.classDeletedWithContents",
  "Class.Duplicated": "audit.actions.classDuplicated",
  "Class.MentorAssigned": "audit.actions.classMentorAssigned",
  "Class.MentorRemoved": "audit.actions.classMentorRemoved",
  "Class.SessionsGenerated": "audit.actions.classSessionsGenerated",
  "Class.TimetableRebuilt": "audit.actions.classTimetableRebuilt",
  "ClassAssistant.ConversationDeleted":
    "audit.actions.classAssistantConversationDeleted",
  "Session.Created": "audit.actions.sessionCreated",
  "Session.Rescheduled": "audit.actions.sessionRescheduled",
  "Session.Cancelled": "audit.actions.sessionCancelled",
  "Session.Completed": "audit.actions.sessionCompleted",
  "Audit.Exported": "audit.actions.auditExported",
  "Audit.Archived": "audit.actions.auditArchived",
  "Audit.ArchiveDownloaded": "audit.actions.auditArchiveDownloaded",
  "Account.ProfileUpdated": "audit.actions.accountProfileUpdated",
  "Account.AvatarUpdated": "audit.actions.accountAvatarUpdated",
  "Account.AvatarRemoved": "audit.actions.accountAvatarRemoved",
  "Account.PasswordChanged": "audit.actions.accountPasswordChanged",
  "Account.PasswordSet": "audit.actions.accountPasswordSet",
  "Account.OtherSessionsEnded": "audit.actions.accountOtherSessionsEnded",
  "Account.Activated": "audit.actions.accountActivated",
  "Auth.LoginFailed": "audit.actions.authLoginFailed",
  "Auth.LoginSucceeded": "audit.actions.authLoginSucceeded",
  "Auth.RefreshTokenReuse": "audit.actions.authRefreshTokenReuse",
  "Auth.AccountLocked": "audit.actions.authAccountLocked",
  "Auth.PasswordReset": "audit.actions.authPasswordReset",
  "Assessment.Deleted": "audit.actions.assessmentDeleted",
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
  AuditArchive: "Audit log archive",
  Material: "Material",
  Submission: "Submission",
  Question: "Question",
  AssessmentAttempt: "Assessment attempt",
  Student: "Student",
  Assessment: "Assessment",
  BulkImportRequest: "Student import request",
  AssistantConversation: "AI assistant conversation",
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
  AuditArchive: "audit.entities.auditArchive",
  Material: "audit.entities.material",
  Submission: "audit.entities.submission",
  Question: "audit.entities.question",
  AssessmentAttempt: "audit.entities.assessmentAttempt",
  Student: "audit.entities.student",
  Assessment: "audit.entities.assessment",
  BulkImportRequest: "audit.entities.bulkImportRequest",
  AssistantConversation: "audit.entities.assistantConversation",
};

export const AUDIT_FIELD_KEYS: Record<string, string> = {
  accounts: "audit.fields.accounts",
  "existing accounts": "audit.fields.existingAccounts",
  file: "audit.fields.file",
  class: "audit.fields.class",
  enrollments: "audit.fields.enrollments",
  status: "audit.fields.status",
  role: "audit.fields.role",
  title: "audit.fields.title",
  deadline: "audit.fields.deadline",
  maxscore: "audit.fields.maxScore",
  "max score": "audit.fields.maxScore",
  maxabsences: "audit.fields.maxAbsences",
  course: "audit.fields.course",
  program: "audit.fields.program",
  name: "audit.fields.name",
  capacity: "audit.fields.capacity",
  mentor: "audit.fields.mentor",
  level: "audit.fields.level",
  date: "audit.fields.date",
  time: "audit.fields.time",
  schedule: "audit.fields.schedule",
  assignments: "audit.fields.assignments",
  materials: "audit.fields.materials",
  format: "audit.fields.format",
  durationms: "audit.fields.durationMs",
  exported: "audit.fields.exported",
  student: "audit.fields.student",
  source: "audit.fields.source",
  target: "audit.fields.target",
  reason: "audit.fields.reason",
  "roster size": "audit.fields.rosterSize",
  rostersize: "audit.fields.rosterSize",
  email: "audit.fields.email",
};

export const AUDIT_FIELD_LABELS: Record<string, string> = {
  accounts: "Accounts",
  "existing accounts": "Existing accounts",
  file: "File",
  class: "Class",
  enrollments: "Enrollments",
  status: "Status",
  role: "Role",
  title: "Title",
  deadline: "Deadline",
  maxscore: "Max score",
  "max score": "Max score",
  maxabsences: "Max absences",
  course: "Course",
  program: "Program",
  name: "Name",
  capacity: "Capacity",
  mentor: "Mentor",
  level: "Level",
  date: "Date",
  time: "Time",
  schedule: "Schedule",
  assignments: "Assignments",
  materials: "Materials",
  format: "Format",
  durationms: "Duration",
  exported: "Exported",
  student: "Student",
  source: "Source",
  target: "Target",
  reason: "Reason",
  "roster size": "Roster size",
  rostersize: "Roster size",
  email: "Email",
};

const translateDynamic = i18n.t as (
  key: string,
  options?: Record<string, unknown>,
) => string;

export function formatAuditField(field: string): string {
  const norm = field.trim().toLowerCase();
  const key = AUDIT_FIELD_KEYS[norm];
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
      // Fallback
    }
  }
  return AUDIT_FIELD_LABELS[norm] ?? field;
}

const ROLE_KEYS: Record<string, string> = {
  admin: "admin",
  coordinator: "coordinator",
  mentor: "mentor",
  student: "student",
  hopeschoolrepresentative: "hopeSchoolRepresentative",
};

const STATUS_KEYS: Record<string, string> = {
  active: "active",
  inactive: "inactive",
  pending: "pending",
  archived: "archived",
  completed: "completed",
  draft: "draft",
  published: "published",
  closed: "closed",
  cancelled: "cancelled",
  rejected: "rejected",
  approved: "approved",
  notconfigured: "notConfigured",
  present: "present",
  absent: "absent",
  late: "late",
  excused: "excused",
};

export function formatAuditValue(field: string, value: string): string {
  const normField = field.trim().toLowerCase();
  const trimmed = value.trim();

  // Technical values
  if (normField === "durationms") {
    const ms = Number(trimmed);
    if (Number.isFinite(ms)) {
      return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`;
    }
  }
  if (normField === "format") {
    const lower = trimmed.toLowerCase();
    if (lower === "xlsx") return "Excel (.xlsx)";
    if (lower === "csv") return "CSV (.csv)";
  }

  // Student Bulk Import accounts added
  const accountsAddedMatch = /^(\d+)\s+student accounts added$/i.exec(trimmed);
  if (accountsAddedMatch) {
    const count = accountsAddedMatch[1];
    return translateDynamic("admin:audit.detailValues.accountsAdded", {
      count,
      defaultValue: `${count} student accounts added`,
    });
  }

  // Existing accounts: X enrolled, Y skipped
  const existingAccountsMatch = /^(d+)s+enrolled,s*(d+)s+skipped$/i.exec(
    trimmed,
  );
  if (existingAccountsMatch) {
    const [, enrolled, skipped] = existingAccountsMatch;
    return translateDynamic(
      "admin:audit.detailValues.existingAccountsSummary",
      {
        enrolled,
        skipped,
        defaultValue: `${enrolled} enrolled, ${skipped} skipped`,
      },
    );
  }

  // Enrollments: X students added; class now has Y active enrollments
  const enrollmentsCompoundMatch =
    /^(\d+)\s+students added(?:;\s*class now has\s+(\d+)\s+active enrollments)?$/i.exec(
      trimmed,
    );
  if (enrollmentsCompoundMatch) {
    const count = enrollmentsCompoundMatch[1];
    const total = enrollmentsCompoundMatch[2];
    if (total) {
      return translateDynamic(
        "admin:audit.detailValues.studentsAddedCompound",
        {
          count,
          total,
          defaultValue: `${count} students added (Class now has ${total} active enrollments)`,
        },
      );
    }
    return translateDynamic("admin:audit.detailValues.studentsAdded", {
      count,
      defaultValue: `${count} students added`,
    });
  }

  // Standalone class enrollments note
  const activeEnrollmentsMatch =
    /^class now has\s+(\d+)\s+active enrollments$/i.exec(trimmed);
  if (activeEnrollmentsMatch) {
    const count = activeEnrollmentsMatch[1];
    return translateDynamic("admin:audit.detailValues.activeEnrollments", {
      count,
      defaultValue: `Class now has ${count} active enrollments`,
    });
  }

  // Active (Activation emails queued)
  if (/^Active\s*\(Activation emails queued\)$/i.test(trimmed)) {
    return translateDynamic("admin:audit.detailValues.activeQueuedEmails", {
      defaultValue: "Active (Activation emails queued)",
    });
  }

  // User roles
  const roleKey = ROLE_KEYS[trimmed.toLowerCase()];
  if (roleKey && (normField === "role" || normField === "roles")) {
    return translateDynamic(`admin:audit.roles.${roleKey}`, {
      defaultValue: trimmed,
    });
  }

  // Common statuses
  const statusKey = STATUS_KEYS[trimmed.toLowerCase()];
  if (statusKey && (normField === "status" || normField === "batch status")) {
    return translateDynamic(`admin:audit.statuses.${statusKey}`, {
      defaultValue: trimmed,
    });
  }

  // "Without reason"
  if (/^without reason$/i.test(trimmed)) {
    return translateDynamic("admin:audit.detailValues.withoutReason", {
      defaultValue: "Without reason",
    });
  }

  return trimmed;
}

export function formatAuditLine(line: string): string {
  const trimmed = line.trim();

  // class now has X active enrollments
  const activeEnrollmentsMatch =
    /^class now has\s+(\d+)\s+active enrollments$/i.exec(trimmed);
  if (activeEnrollmentsMatch) {
    const count = activeEnrollmentsMatch[1];
    return translateDynamic("admin:audit.detailValues.activeEnrollments", {
      count,
      defaultValue: `Class now has ${count} active enrollments`,
    });
  }

  // Student list submitted for review.
  if (/^Student list submitted for review\.?$/i.test(trimmed)) {
    return translateDynamic("admin:audit.detailValues.studentListSubmitted", {
      defaultValue: "Student list submitted for review.",
    });
  }

  // Review completed: X accepted, Y rejected, Z skipped (already enrolled); batch status: S.
  const reviewMatch =
    /^Review completed:\s*(\d+)\s*accepted,\s*(\d+)\s*rejected,\s*(\d+)\s*skipped\s*\(already enrolled\);\s*batch status:\s*(\w+)\.?$/i.exec(
      trimmed,
    );
  if (reviewMatch) {
    const [, accepted, rejected, skipped, status] = reviewMatch;
    const statusLower = status.toLowerCase();
    const statusKey = STATUS_KEYS[statusLower];
    const statusText = statusKey
      ? translateDynamic(`admin:audit.statuses.${statusKey}`, {
          defaultValue: status,
        })
      : status;
    return translateDynamic("admin:audit.detailValues.reviewCompleted", {
      accepted,
      rejected,
      skipped,
      status: statusText,
      defaultValue: `Review completed: ${accepted} accepted, ${rejected} rejected, ${skipped} skipped (already enrolled); batch status: ${status}`,
    });
  }

  // Student rows: X; status: Cancelled by Hope School representative
  const cancelMatch =
    /^Student rows:\s*(\d+);\s*status:\s*Cancelled by Hope School representative$/i.exec(
      trimmed,
    );
  if (cancelMatch) {
    const count = cancelMatch[1];
    return translateDynamic("admin:audit.detailValues.studentRowsCancelled", {
      count,
      defaultValue: `Student rows: ${count}; status: Cancelled by Hope School representative`,
    });
  }

  // Student #X transferred from class #Y to class #Z.
  const transferMatch =
    /^Student #(\d+) transferred from class #(\d+) to class #(\d+)\.?$/i.exec(
      trimmed,
    );
  if (transferMatch) {
    const [, studentId, sourceId, targetId] = transferMatch;
    return translateDynamic("admin:audit.detailValues.studentTransferred", {
      studentId,
      sourceId,
      targetId,
      defaultValue: `Student #${studentId} transferred from class #${sourceId} to class #${targetId}.`,
    });
  }

  // Resend activation for user #X
  const resendMatch = /^Resend activation for user #(\d+)$/i.exec(trimmed);
  if (resendMatch) {
    const userId = resendMatch[1];
    return translateDynamic("admin:audit.detailValues.resendActivation", {
      userId,
      defaultValue: `Resend activation for user #${userId}`,
    });
  }

  return trimmed;
}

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
    .flatMap((part) => part.split(/;\s*(?=[A-Za-z0-9_]+[:=])/))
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
