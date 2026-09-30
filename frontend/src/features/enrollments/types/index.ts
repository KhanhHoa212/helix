import type { UserStatus } from "@/features/auth/types";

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
  classId: number;
  studentUserIds?: number[];
}

export interface GetEnrollmentsParams {
  classId: number;
  status?: EnrollmentStatus;
  search?: string;
  pageNumber?: number;
  pageSize?: number;
}
