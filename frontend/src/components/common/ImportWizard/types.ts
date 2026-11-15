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
  /** Student import only: what submitting this row will do with the account. */
  accountStatus?: ImportAccountStatus | null;
}

export type ImportAccountStatus =
  | "New"
  | "Existing"
  | "AlreadyInClass"
  | "Inactive";

export interface ImportValidationSummary {
  totalRows: number;
  validCount: number;
  errorCount: number;
}
