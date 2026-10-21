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
