import type { UserStatus } from "@/features/auth/types";

export interface TransferTarget {
  id: number;
  name: string;
  mentorName: string | null;
  capacity: number;
  activeEnrollmentsCount: number;
  startDate: string | null;
  endDate: string | null;
  schedulePattern: string | null;
  scheduleSlots:
    | { dayOfWeek: string; startTime: string; endTime: string }[]
    | null;
}

export interface TransferTargetsParams {
  sourceClassId: number;
  studentId: number;
  search?: string;
  pageNumber: number;
  pageSize: number;
}

export type EnrollmentStatus = "Active" | "Transferred" | "Dropped";

export interface ClassEnrollment {
  id: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  studentPhone?: string | null;
  studentStatus: UserStatus;
  classId: number;
  className: string;
  status: EnrollmentStatus;
  enrolledAt: string;
  unenrolledAt?: string | null;
  transferredToClassId?: number | null;
  transferredToClassName?: string | null;
  attendedSessionsCount?: number;
  totalRecordedSessionsCount?: number;
  submittedAssignmentsCount?: number;
  totalClassAssignmentsCount?: number;
  averageScore?: number | null;
  unrecordedSessionsCount?: number;
  legacyAttendanceRecordsCount?: number;
  missingAssignmentsCount?: number;
  upcomingAssignmentsCount?: number;
  returnedAssignmentsCount?: number;
}

export interface BatchEnrollmentResult {
  batchId: number;
  classId: number;
  className: string;
  enrolledCount: number;
  alreadyEnrolledCount: number;
  totalActiveInClass: number;
  classCapacity: number;
}

export interface EnrollBatchRequest {
  expectedPreviewVersion?: string;
  classId: number;
  studentUserIds?: number[];
}

export interface BatchEnrollmentPreview {
  className: string;
  candidateCount: number;
  alreadyEnrolledCount: number;
  toEnrollCount: number;
  activeCount: number;
  capacity: number;
  canEnroll: boolean;
  blockedReason: string | null;
  version: string;
}

export interface GetEnrollmentsParams {
  classId: number;
  status?: EnrollmentStatus;
  search?: string;
  pageNumber?: number;
  pageSize?: number;
}
