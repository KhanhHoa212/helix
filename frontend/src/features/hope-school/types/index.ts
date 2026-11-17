export interface HopeSchoolSummary {
  totalStudentsImported: number;
  activeStudentsCount: number;
  /** Students whose import rows are still waiting for the coordinator's review. */
  awaitingReviewStudentsCount: number;
  assignedStudentsCount: number;
  unassignedStudentsCount: number;
  totalBatchesSubmitted: number;
  pendingBatchesCount: number;
  approvedBatchesCount: number;
  rejectedBatchesCount: number;
  totalClassesCount?: number;
  /** Included in totalBatchesSubmitted. */
  cancelledBatchesCount?: number;
}

export interface HopeSchoolStudentPlacement {
  classId: number;
  className: string;
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  enrolledAt: string;
}

export interface HopeSchoolStudentTracking {
  studentId: number;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  importBatchId: number;
  importedAt: string;
  placements: HopeSchoolStudentPlacement[];
}

export interface HopeSchoolProgramLookupClass {
  id: number;
  name: string;
  capacity: number;
  activeEnrollmentsCount: number;
  status: "Upcoming" | "InProgress" | "Completed" | "Archived";
  startDate?: string | null;
  endDate?: string | null;
}

export interface HopeSchoolProgramLookupCourse {
  id: number;
  name: string;
  classes?: HopeSchoolProgramLookupClass[];
}

export interface HopeSchoolProgramLookup {
  id: number;
  name: string;
  courses: HopeSchoolProgramLookupCourse[];
}

export interface HopeSchoolStudentImport {
  batchId: number;
  submittedAt: string;
  className: string | null;
  reviewStatus: "Pending" | "Accepted" | "Rejected" | "Skipped" | "Cancelled";
  reviewedAt: string | null;
  rejectionReason: string | null;
}

export interface HopeSchoolStudentDetail {
  studentId: number;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  placements: HopeSchoolStudentPlacement[];
  imports: HopeSchoolStudentImport[];
  pastPlacements: HopeSchoolPastPlacement[];
}

/** A class the student left by transfer (with the new class) or drop. */
export interface HopeSchoolPastPlacement {
  classId: number;
  className: string;
  courseName: string;
  programName: string;
  enrolledAt: string;
  endedAt: string | null;
  status: "Transferred" | "Dropped";
  transferredToClassName: string | null;
}

/** Student-tracking filter choices: Active and Completed programs (never Draft/Archived). */
export interface HopeSchoolFilterProgram {
  id: number;
  name: string;
  status: "Active" | "Completed";
  courses: { id: number; name: string }[];
}

export interface HopeSchoolStudentsTrackingParams {
  searchTerm?: string;
  placementStatus?: string;
  programId?: number;
  courseId?: number;
  pageNumber?: number;
  pageSize?: number;
}

export interface HopeSchoolProgramsParams {
  searchTerm?: string;
  status?: string;
  hasEnrolledStudents?: boolean;
  sortBy?: string;
  pageNumber?: number;
  pageSize?: number;
}

export interface HopeSchoolProgramCourse {
  id: number;
  name: string;
  level: string;
  classCount: number;
  enrolledStudents: number;
  classes: HopeSchoolProgramClass[];
}

/** A non-archived class with its seats and Hope School head-count. */
export interface HopeSchoolProgramClass {
  id: number;
  name: string;
  status: "Upcoming" | "InProgress" | "Completed";
  startDate: string | null;
  endDate: string | null;
  capacity: number;
  activeEnrollments: number;
  hopeStudents: number;
}

export interface HopeSchoolProgram {
  id: number;
  name: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  courseCount: number;
  classCount: number;
  hopeSchoolStudentsEnrolled: number;
  hopeSchoolLink?: string | null;
  courses: HopeSchoolProgramCourse[];
}

// ── Shared reports (Phase 3) ─────────────────────────────────────

/** Attendance over started, non-cancelled sessions. Rate = (Present + Late) / (Present + Late + Absent). */
export interface ReportAttendance {
  present: number;
  late: number;
  absent: number;
  excused: number;
  notRecorded: number;
  rate: number | null;
}

/** Published assignments due since the student joined, and how many were submitted. */
export interface ReportAssignments {
  due: number;
  submitted: number;
  completionRate: number | null;
}

/**
 * 20% absence rule: sessions the student is expected at (held + still scheduled, not
 * cancelled), Absent records so far and how many whole absences are allowed.
 */
export interface ReportAbsence {
  expectedSessions: number;
  absences: number;
  allowedAbsences: number;
  exceedsLimit: boolean;
}

export interface ReportStudentRow {
  studentId: number;
  fullName: string;
  attendance: ReportAttendance;
  assignments: ReportAssignments;
  absence: ReportAbsence;
  /** False for students of the class who did not come from a Hope School list. */
  isHopeStudent: boolean;
}

export interface ReportScheduleSlot {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
}

export interface ReportClassInfo {
  mentorName: string | null;
  capacity: number;
  activeEnrollments: number;
  totalSessions: number;
  heldSessions: number;
  schedule: ReportScheduleSlot[];
}

export type ReportSessionAttendance =
  | "Present"
  | "Late"
  | "Absent"
  | "Excused"
  | "NotRecorded"
  | "Upcoming";

export interface ReportSessionRow {
  sessionId: number;
  date: string;
  startTime: string;
  endTime: string;
  title: string | null;
  attendance: ReportSessionAttendance;
  note: string | null;
}

export type ReportAssignmentStatus =
  | "Submitted"
  | "Late"
  | "Graded"
  | "Returned"
  | "Missing"
  | "Open";

export interface ReportAssignmentRow {
  assignmentId: number;
  title: string;
  deadline: string;
  maxScore: number;
  status: ReportAssignmentStatus;
  submittedAt: string | null;
  /** Null when not graded or when the student cannot see the score yet. */
  score: number | null;
  feedback: string | null;
}

/** One Hope student inside one shared class. */
export interface ReportStudentDetail {
  programId: number;
  programName: string;
  classId: number;
  className: string;
  courseName: string;
  classStatus: string;
  classStartDate: string | null;
  classEndDate: string | null;
  classInfo: ReportClassInfo;
  studentId: number;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  enrolledAt: string;
  attendance: ReportAttendance;
  absence: ReportAbsence;
  assignmentTotals: ReportAssignments;
  sessions: ReportSessionRow[];
  assignments: ReportAssignmentRow[];
  generatedAt: string;
}

export interface ReportClass {
  classId: number;
  className: string;
  courseName: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  hopeStudents: number;
  attendance: ReportAttendance;
  assignments: ReportAssignments;
  students: ReportStudentRow[];
  info: ReportClassInfo;
  studentsOverAbsenceLimit: number;
}

// ── Read-only class workspace ───────────────────────────────────

export interface HopeNextSession {
  sessionId: number;
  date: string;
  startTime: string;
  endTime: string;
}

export type HopeClassStatus = "Upcoming" | "InProgress" | "Completed";

/** A class holding Hope School students, as listed on the Classes page. */
export interface HopeClassCard {
  classId: number;
  className: string;
  status: HopeClassStatus;
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  startDate: string | null;
  endDate: string | null;
  mentorName: string | null;
  hopeStudents: number;
  activeEnrollments: number;
  capacity: number;
  heldSessions: number;
  totalSessions: number;
  schedule: ReportScheduleSlot[];
  nextSession: HopeNextSession | null;
}

export interface HopeClassesParams {
  searchTerm?: string;
  programId?: number;
  courseId?: number;
  status?: HopeClassStatus;
  pageNumber?: number;
  pageSize?: number;
}

export type HopeSessionStatus =
  | "Scheduled"
  | "InProgress"
  | "Completed"
  | "Cancelled";

export interface HopeSessionSlot {
  sessionId: number;
  number: number;
  date: string;
  startTime: string;
  endTime: string;
  title: string | null;
  status: HopeSessionStatus;
}

export interface HopeClassDetail {
  class: HopeClassCard;
  /** Whole-class figures and the 20% absence rule; rows say who is a Hope student. */
  report: ReportClass;
  sessions: HopeSessionSlot[];
  generatedAt: string;
}

export interface HopeSessionAttendanceRow {
  studentId: number;
  fullName: string;
  email: string;
  isHopeStudent: boolean;
  attendance: ReportSessionAttendance;
  note: string | null;
}

export interface HopeAssignmentResult {
  studentId: number;
  fullName: string;
  isHopeStudent: boolean;
  status: ReportAssignmentStatus;
  submittedAt: string | null;
  /** Null when not graded or not yet released to the student. */
  score: number | null;
  feedback: string | null;
}

export interface HopeSessionAssignment {
  assignmentId: number;
  title: string;
  kind: "Exercise" | "Submission";
  deadline: string;
  maxScore: number;
  submittedCount: number;
  results: HopeAssignmentResult[];
}

export interface HopeMaterial {
  materialId: number;
  title: string;
  fileType: string;
  fileSize: number | null;
  uploadedAt: string;
  scope: "Session" | "Class";
  isPostSession: boolean;
}

/** One lesson, read-only. `meetingLink` is only sent from 15 minutes before the start (BR-18). */
export interface HopeSessionDetail {
  sessionId: number;
  classId: number;
  number: number;
  date: string;
  startTime: string;
  endTime: string;
  title: string | null;
  status: HopeSessionStatus;
  mentorName: string | null;
  notes: string | null;
  recordingLink: string | null;
  meetingLink: string | null;
  hasMeetingLink: boolean;
  attendance: HopeSessionAttendanceRow[];
  assignments: HopeSessionAssignment[];
  materials: HopeMaterial[];
}

// ── Dashboard widgets and student history ───────────────────────

export interface HopeTodaySession {
  sessionId: number;
  classId: number;
  className: string;
  courseName: string;
  mentorName: string | null;
  date: string;
  startTime: string;
  endTime: string;
  title: string | null;
  status: HopeSessionStatus;
  /** Only sent from 15 minutes before the start (BR-18). */
  meetingLink: string | null;
  hasMeetingLink: boolean;
  hopeStudents: number;
}

export interface HopeToday {
  /** False when nothing is scheduled today and the list shows the next lessons. */
  isToday: boolean;
  sessions: HopeTodaySession[];
}

export interface HopeAttentionItem {
  studentId: number;
  fullName: string;
  classId: number;
  className: string;
  absence: ReportAbsence;
  assignments: ReportAssignments;
}

export interface HopeAttention {
  total: number;
  items: HopeAttentionItem[];
}

export interface HopeAttendanceLogRow {
  sessionId: number;
  date: string;
  startTime: string;
  endTime: string;
  title: string | null;
  attendance: Exclude<ReportSessionAttendance, "Upcoming">;
  note: string | null;
}

/** One class of a Hope student: its own rate, 20% rule (current classes) and held lessons. */
export interface HopeClassAttendance {
  classId: number;
  className: string;
  courseName: string;
  programName: string;
  isCurrent: boolean;
  summary: ReportAttendance;
  absence: ReportAbsence | null;
  rows: HopeAttendanceLogRow[];
  truncated: boolean;
}

export interface HopeStudentAttendance {
  classes: HopeClassAttendance[];
}

export interface HopeGradebookRow {
  assignmentId: number;
  title: string;
  deadline: string;
  maxScore: number;
  /** "Open" never appears: only submitted or due assignments are listed. */
  status: Exclude<ReportAssignmentStatus, "Open">;
  submittedAt: string | null;
  score: number | null;
  feedback: string | null;
}

/** One class of a Hope student: completion over due assignments and every result. */
export interface HopeClassGradebook {
  classId: number;
  className: string;
  courseName: string;
  programName: string;
  isCurrent: boolean;
  totals: ReportAssignments;
  assignments: HopeGradebookRow[];
  truncated: boolean;
}

export interface HopePlacementResult {
  attemptId: number;
  assessmentTitle: string;
  totalScore: number;
  maxScore: number;
  percent: number;
  suggestedLevel: string;
  cefrLevel: string;
  takenAt: string;
}

export interface HopeStudentGradebook {
  classes: HopeClassGradebook[];
  placements: HopePlacementResult[];
}
