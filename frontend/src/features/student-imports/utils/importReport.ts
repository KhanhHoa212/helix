import type { ImportBatchDetail } from "@/features/student-imports/types";
import { translate } from "@/shared/i18n/config";

function csvCell(value: string): string {
  const guarded = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${guarded.replace(/"/g, '""')}"`;
}

/** Translate report labels at export time; preserve identifiers and authored data. */
export function buildImportReportCsv(batch: ImportBatchDetail): string {
  const headers = (
    ["row", "name", "email", "phone", "result", "userId"] as const
  ).map((key) => csvCell(translate(`imports:csv.${key}`)));
  const rows = batch.rows.map((row) => [
    row.sourceRowNumber,
    csvCell(row.fullName || ""),
    csvCell(row.email || ""),
    csvCell(row.phone || ""),
    csvCell(
      row.createdUserId
        ? translate("imports:csv.created")
        : batch.status === "Approved"
          ? translate("imports:csv.existing")
          : translate(`imports:status.${batch.status}`),
    ),
    row.createdUserId || "",
  ]);
  return (
    "\uFEFF" +
    [headers.join(","), ...rows.map((row) => row.join(","))].join("\n")
  );
}
