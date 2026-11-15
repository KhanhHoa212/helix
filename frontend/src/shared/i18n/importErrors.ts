import { translate } from "./config";
export const importErrorKeys = {
  IMPORT_BATCH_NOT_FOUND: "imports:batchNotFound",
  IMPORT_ACCESS_DENIED: "imports:accessDenied",
  HOPE_WORKSPACE_FORBIDDEN: "hopeRep:workspaceForbidden",
  IMPORT_FILE_INVALID: "imports:validation.IMPORT_FILE_INVALID",
  IMPORT_FILE_SIZE: "imports:validation.IMPORT_FILE_SIZE",
  IMPORT_FILE_SHEET: "imports:validation.IMPORT_FILE_SHEET",
  IMPORT_FILE_HEADERS: "imports:validation.IMPORT_FILE_HEADERS",
  IMPORT_FILE_EMPTY: "imports:validation.IMPORT_FILE_EMPTY",
  IMPORT_FILE_ROWS: "imports:validation.IMPORT_FILE_ROWS",
  IMPORT_LIST_SIZE: "imports:validation.IMPORT_LIST_SIZE",
  IMPORT_ROW_LIMIT: "imports:validation.IMPORT_ROW_LIMIT",
  IMPORT_NAME_REQUIRED: "imports:validation.IMPORT_NAME_REQUIRED",
  IMPORT_NAME_LONG: "imports:validation.IMPORT_NAME_LONG",
  IMPORT_EMAIL_REQUIRED: "imports:validation.IMPORT_EMAIL_REQUIRED",
  IMPORT_EMAIL_LONG: "imports:validation.IMPORT_EMAIL_LONG",
  IMPORT_EMAIL_FORMAT: "imports:validation.IMPORT_EMAIL_FORMAT",
  IMPORT_EMAIL_EXISTS: "imports:validation.IMPORT_EMAIL_EXISTS",
  IMPORT_EMAIL_DUPLICATE: "imports:validation.IMPORT_EMAIL_DUPLICATE",
  IMPORT_EMAIL_PENDING: "imports:validation.IMPORT_EMAIL_PENDING",
  IMPORT_EMAIL_NOT_STUDENT: "imports:validation.IMPORT_EMAIL_NOT_STUDENT",
  IMPORT_PHONE_LONG: "imports:validation.IMPORT_PHONE_LONG",
  IMPORT_PHONE_FORMAT: "imports:validation.IMPORT_PHONE_FORMAT",
  IMPORT_ROW_NUMBER: "imports:validation.IMPORT_ROW_NUMBER",
  IMPORT_FILENAME_LONG: "imports:validation.IMPORT_FILENAME_LONG",
  IMPORT_REQUEST_ID: "imports:validation.IMPORT_REQUEST_ID",
  IMPORT_CHANGED: "imports:validation.IMPORT_CHANGED",
  CLASS_CAPACITY_EXCEEDED: "admin:bulkImport.classCapacityExceeded",
  CLASS_ENDED: "admin:bulkImport.classEnded",
  CLASS_NOT_OPEN: "admin:bulkImport.classNotOpen",
  CLASS_NOT_FOUND: "admin:bulkImport.classNotFound",
} as const;
export function formatImportIssue(issue: {
  message: string;
  code?: string | null;
  parameters?: Record<string, unknown> | null;
}): string {
  if (
    issue.code === "IMPORT_EMAIL_DUPLICATE" &&
    typeof issue.parameters?.row === "number"
  )
    return translate("imports:validation.duplicateRow", {
      row: issue.parameters.row,
    });
  const column = issue.parameters?.Column;
  if (
    issue.code === "IMPORT_FILE_HEADERS" &&
    typeof column === "number" &&
    Number.isInteger(column) &&
    column >= 1 &&
    column <= 3
  ) {
    return translate("imports:validation.headersColumn", {
      column,
      header: ["Full Name *", "Email *", "Phone"][column - 1],
    });
  }
  const key = importErrorKeys[issue.code as keyof typeof importErrorKeys];
  return typeof key === "string" ? translate(key) : issue.message;
}
