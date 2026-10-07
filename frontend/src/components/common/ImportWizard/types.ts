export interface ImportPreviewRowLike {
  rowNumber: number;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  isValid: boolean;
  errors: { field: string; message: string }[];
}

export interface ImportValidationSummary {
  totalRows: number;
  validCount: number;
  errorCount: number;
}
