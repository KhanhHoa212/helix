import type { PaginationParams } from "@/shared/types/api";

export type ImportBatchStatus =
  | "Pending"
  | "Approved"
  | "Rejected"
  | "Cancelled";

export interface ImportBatchSummary {
  id: number;
  fileName: string | null;
  status: ImportBatchStatus;
  totalRecords: number;
  submittedById: number;
  submittedByName: string;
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
}

export interface ImportBatchDetail extends ImportBatchSummary {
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
  rows: {
    sourceRowNumber: number;
    fullName: string;
    email: string;
    phone: string | null;
  }[];
}

export interface ImportBatchListParams extends PaginationParams {
  status?: ImportBatchStatus;
  searchTerm?: string;
}
