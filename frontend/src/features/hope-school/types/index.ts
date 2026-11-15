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

export interface ReportStudentRow {
  studentId: number;
  fullName: string;
  attendance: ReportAttendance;
  assignments: ReportAssignments;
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
}

export interface ProgramReport {
  programId: number;
  programName: string;
  programStatus: string;
  startDate: string | null;
  endDate: string | null;
  hopeSchoolLink: string | null;
  shared: boolean;
  generatedAt: string;
  classes: ReportClass[];
}

export interface SharedProgramReport {
  programId: number;
  name: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  hopeSchoolLink: string | null;
  classesWithHopeStudents: number;
  hopeStudents: number;
}
