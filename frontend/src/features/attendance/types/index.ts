export type AttendanceStatus = "Present" | "Late" | "Absent" | "Excused";

export interface CourseAttendancePolicy {
  courseId: number;
  courseName: string;
  maxAbsences: number | null;
  updatedAt: string | null;
}

export interface StudentAttendanceSummary {
  studentId: number;
  studentName: string;
  presentCount: number;
  absentCount: number;
  unrecordedCount: number;
  legacyCount: number;
  eligibleCount: number;
  warning: "NotConfigured" | "WithinLimit" | "AtLimit" | "Exceeded";
}

export interface ClassAttendanceSummary {
  classId: number;
  className: string;
  policy: CourseAttendancePolicy;
  students: import("@/shared/types/api").PagedResponse<StudentAttendanceSummary>;
}

export interface Attendance {
  id?: number | null;
  sessionId: number;
  studentId: number;
  studentName: string;
  status: AttendanceStatus;
  note?: string | null;
  recordedBy?: number | null;
  recordedAt?: string | null;
  isRecorded: boolean;
  isLocked: boolean;
  updatedAt?: string | null;
  serverNow?: string | null;
  editableUntil?: string | null;
  editableFrom?: string | null;
}

export interface AttendanceInput {
  status: "Present" | "Absent";
  note?: string | null;
  expectedUpdatedAt?: string | null;
}

export interface AttendanceHistoryRow {
  id: number;
  sessionId: number;
  studentId: number;
  studentName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  sessionTitle?: string | null;
  status: AttendanceStatus;
  note?: string | null;
  recordedBy?: string | null;
  recordedAt?: string | null;
}
export interface AttendanceHistoryFilters {
  fromDate?: string;
  toDate?: string;
  studentId?: number;
  search?: string;
}
export interface AttendanceExport {
  classId: number;
  studentId?: number | null;
  search?: string | null;
  id: number;
  status: "Queued" | "Processing" | "Ready" | "Failed";
  fromDate: string;
  toDate: string;
  rowCount: number | null;
  failureCode: string | null;
  createdAt: string;
  expiresAt: string | null;
  isExpired: boolean;
}
