import type { PaginationParams } from "@/shared/types/api";

export type ImportBatchStatus =
  | "Pending"
  | "Approved"
  | "Rejected"
  | "Cancelled";

export type ImportRowReviewStatus =
  | "Pending"
  | "Accepted"
  | "Rejected"
  | "Skipped";

export interface ImportBatchSummary {
  id: number;
  fileName: string | null;
  status: ImportBatchStatus;
  totalRecords: number;
  submittedById: number;
  submittedByName: string;
  classId?: number | null;
  className?: string | null;
  createdAt: string;
  updatedAt: string;
  reviewedById?: number | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
}

export interface ImportBatchRow {
  id: number;
  sourceRowNumber: number;
  fullName: string;
  email: string;
  phone: string | null;
  createdUserId?: number | null;
  matchedUserId?: number | null;
  reviewStatus: ImportRowReviewStatus;
  reviewedById?: number | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  enrollmentId?: number | null;
  existingFullName?: string | null;
  existingPhone?: string | null;
  hasNameMismatch: boolean;
  hasPhoneMismatch: boolean;
}

export interface ImportBatchDetail extends ImportBatchSummary {
  classCapacity?: number | null;
  classActiveCount?: number | null;
  courseName?: string | null;
  programName?: string | null;
  classStatus?: "Upcoming" | "InProgress" | "Completed" | "Archived" | null;
  /** Calendar dates (yyyy-MM-dd). */
  classStartDate?: string | null;
  classEndDate?: string | null;
  mentorName?: string | null;
  /** Pending rows that would take a seat; only set while the batch is Pending. */
  seatsNeeded?: number | null;
  rows: ImportBatchRow[];
}

export interface ImportPreviewRow {
  rowNumber: number;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  isValid: boolean;
  errors: {
    field: string;
    message: string;
    code?: string | null;
    parameters?: Record<string, unknown> | null;
  }[];
  accountStatus?: "New" | "Existing" | "AlreadyInClass" | "Inactive" | null;
}

export interface ImportValidationResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  rows: ImportPreviewRow[];
}

export interface SubmitImportBatchInput {
  clientRequestId: string;
  fileName: string;
  classId?: number | null;
  rows: {
    sourceRowNumber: number;
    fullName: string;
    email: string;
    phone: string | null;
  }[];
}

export interface ReviewImportBatchRowDecision {
  rowId: number;
  accept: boolean;
  updateName?: boolean;
  updatePhone?: boolean;
  rejectionReason?: string | null;
}

export interface ReviewImportBatchInput {
  expectedUpdatedAt: string;
  rowDecisions: ReviewImportBatchRowDecision[];
  defaultRejectionReason?: string | null;
}

export interface ImportBatchListParams extends PaginationParams {
  status?: ImportBatchStatus;
  searchTerm?: string;
}
