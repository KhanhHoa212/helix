import type { AuditLog } from "@/features/admin/types";

const academic = "/admin/academic";

/**
 * Where an audit row's subject can be inspected in the Admin workspace.
 * - `route`: a page that can be opened directly.
 * - `session`: the row only stores a session id; the page resolves its class first.
 * - `null`: nothing to open (deleted record, file export, or no Admin page for it).
 */
export type AuditTarget =
  | { kind: "route"; to: string }
  | { kind: "session"; sessionId: number }
  | null;

const positiveId = (value?: string | null): number | null => {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

/** Duplicate rows keep the source id as entity; the copy's id is only in the details. */
const duplicatedCopyId = (details?: string | null): number | null => {
  const match = /(?:New (?:class|course) #|→ Program #)(\d+)/.exec(
    details ?? "",
  );
  return positiveId(match?.[1]);
};

const classTab = (action: string): string => {
  if (
    action.startsWith("Enrollment.") ||
    action === "StudentImport.EnrolledToClass"
  )
    return "/students";
  if (
    action === "Class.SessionsGenerated" ||
    action === "Class.TimetableRebuilt"
  )
    return "/sessions";
  if (action === "Class.MentorAssigned" || action === "Class.MentorRemoved")
    return "/mentor";
  return "";
};

export function resolveAuditTarget(log: AuditLog): AuditTarget {
  const action = log.action;
  // The record no longer exists, so there is no page to open. Rows whose entity is the
  // parent class (assignment deleted) or that name their class (material) still link.
  if (
    (action.endsWith(".Deleted") || action.endsWith(".DeletedWithContents")) &&
    action !== "Assignment.Deleted" &&
    action !== "Material.Deleted"
  )
    return null;

  const id = action.endsWith(".Duplicated")
    ? (duplicatedCopyId(log.details) ?? positiveId(log.entityId))
    : positiveId(log.entityId);

  // Bulk import rows enroll students into a class, or point to the bulk import tool
  if (
    action === "User.BulkImported" ||
    log.entityType === "BulkImportRequest" ||
    log.entityType === "UserBatch"
  ) {
    const classId = positiveId(
      /(?:\(ID:\s*|of class #|class\s*#|Class:\s*[^(]+\(ID:\s*)(\d+)\)?/i.exec(
        log.details ?? "",
      )?.[1],
    );
    if (classId) {
      return { kind: "route", to: `${academic}/classes/${classId}/students` };
    }
    return { kind: "route", to: "/admin/users/import" };
  }

  switch (log.entityType) {
    case "Program":
      return id ? { kind: "route", to: `${academic}/programs/${id}` } : null;
    case "Course":
      return id ? { kind: "route", to: `${academic}/courses/${id}` } : null;
    case "Class":
      return id
        ? { kind: "route", to: `${academic}/classes/${id}${classTab(action)}` }
        : null;
    case "User":
    case "Student":
      return id ? { kind: "route", to: `/admin/users?edit=${id}` } : null;
    case "ImportBatch":
      return id ? { kind: "route", to: `/admin/import-reviews/${id}` } : null;
    case "Session":
      return id ? { kind: "session", sessionId: id } : null;
    case "Material": {
      // The material itself is gone; a class material still points at its class.
      const classId = positiveId(
        /of class #(\d+)/.exec(log.details ?? "")?.[1],
      );
      return classId
        ? { kind: "route", to: `${academic}/classes/${classId}` }
        : null;
    }
    case "Attendance": {
      // Attendance rows store "<sessionId>" or "<sessionId>:<studentId>".
      const sessionId = positiveId(log.entityId?.split(":")[0]);
      return sessionId ? { kind: "session", sessionId } : null;
    }
    default:
      return null;
  }
}
