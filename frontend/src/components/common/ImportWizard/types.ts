export interface ImportPreviewRowLike {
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

export interface ImportValidationSummary {
  totalRows: number;
  validCount: number;
  errorCount: number;
}
