import type {
  HopeSessionStatus,
  ReportAssignmentStatus,
  ReportSessionAttendance,
} from "../../types";

// `as const satisfies` keeps each translation key a literal, as the typed `tr` requires.
export const attendanceStyle = {
  Present: {
    key: "hopeRep:sessionPresent",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  Late: {
    key: "hopeRep:sessionLate",
    tone: "border-amber-200 bg-amber-50 text-amber-800",
  },
  Absent: {
    key: "hopeRep:sessionAbsent",
    tone: "border-rose-200 bg-rose-50 text-rose-800",
  },
  Excused: {
    key: "hopeRep:sessionExcused",
    tone: "border-slate-200 bg-slate-50 text-slate-700",
  },
  NotRecorded: {
    key: "hopeRep:sessionNotRecorded",
    tone: "border-dashed border-slate-300 bg-white text-ink-subtle",
  },
  Upcoming: {
    key: "hopeRep:sessionUpcoming",
    tone: "border-sky-200 bg-sky-50 text-sky-800",
  },
} as const satisfies Record<
  ReportSessionAttendance,
  { key: string; tone: string }
>;

export const assignmentStyle = {
  Submitted: { key: "hopeRep:assignmentSubmitted", tone: "info" },
  Late: { key: "hopeRep:assignmentLate", tone: "warning" },
  Graded: { key: "hopeRep:assignmentGraded", tone: "success" },
  Returned: { key: "hopeRep:assignmentReturned", tone: "success" },
  Missing: { key: "hopeRep:assignmentMissing", tone: "danger" },
  Open: { key: "hopeRep:assignmentOpen", tone: "neutral" },
} as const satisfies Record<
  ReportAssignmentStatus,
  { key: string; tone: "success" | "warning" | "danger" | "neutral" | "info" }
>;

/** Lesson slot status: Scheduled, InProgress, Completed or Cancelled. */
export const sessionStatusStyle = {
  Scheduled: {
    key: "hopeRep:sessionStatusScheduled",
    tone: "bg-slate-100 text-slate-700",
  },
  InProgress: {
    key: "hopeRep:sessionStatusInProgress",
    tone: "bg-sky-100 text-sky-800",
  },
  Completed: {
    key: "hopeRep:sessionStatusCompleted",
    tone: "bg-emerald-100 text-emerald-800",
  },
  Cancelled: {
    key: "hopeRep:sessionStatusCancelled",
    tone: "bg-rose-100 text-rose-700 line-through",
  },
} as const satisfies Record<HopeSessionStatus, { key: string; tone: string }>;
