export type AttendanceStatus = "Present" | "Late" | "Absent" | "Excused";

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
}

export interface AttendanceInput {
  status: AttendanceStatus;
  note?: string | null;
  expectedUpdatedAt?: string | null;
}
