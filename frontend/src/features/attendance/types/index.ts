import type { PagedResponse } from "@/shared/types/api";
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
  needsReviewCount?: number;
  eligibleCount: number;
  warning:
    | "NotConfigured"
    | "WithinLimit"
    | "AtLimit"
    | "Exceeded"
    | "NoConfirmedData";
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
  status: AttendanceStatus | null;
  recordingState?:
    | "Confirmed"
    | "NotRecorded"
    | "NeedsReview"
    | "NotApplicable";
  recordingSource?: "Manual" | "LegacyAutomatic" | "LegacyUnknown" | null;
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
  correctionReason?: string;
}

export interface SessionAttendancePage extends PagedResponse<Attendance> {
  summary?: {
    expected: number;
    confirmed: number;
    present: number;
    absent: number;
    needsReview: number;
    notRecorded: number;
    applicable?: boolean;
  };
}
