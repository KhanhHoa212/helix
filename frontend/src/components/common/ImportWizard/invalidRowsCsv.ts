import { formatImportIssue } from "@/shared/i18n/importErrors";
import { translate } from "@/shared/i18n/config";
import type { ImportPreviewRowLike } from "./types";

/** Quote a cell and neutralise spreadsheet formulas (same guard as the batch report). */
function csvCell(value: string): string {
  const guarded = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${guarded.replace(/"/g, '""')}"`;
}

/**
 * Rows that failed validation, with their source row number and every error message,
 * so the file can be fixed in Excel. The BOM keeps Vietnamese text readable in Excel.
 */
export function buildInvalidRowsCsv(rows: ImportPreviewRowLike[]): string {
  const headers = [
    translate("imports:csv.row"),
    translate("imports:csv.name"),
    translate("imports:csv.email"),
    translate("imports:csv.phone"),
    translate("hopeRep:errorDetails"),
  ].map(csvCell);
  const lines = rows
    .filter((row) => !row.isValid)
    .map((row) =>
      [
        String(row.rowNumber),
        csvCell(row.fullName ?? ""),
        csvCell(row.email ?? ""),
        csvCell(row.phone ?? ""),
        csvCell(
          row.errors.map((error) => formatImportIssue(error)).join(" | "),
        ),
      ].join(","),
    );
  return "\uFEFF" + [headers.join(","), ...lines].join("\n");
}

export function downloadInvalidRowsCsv(
  rows: ImportPreviewRowLike[],
  fileName: string,
): void {
  const blob = new Blob([buildInvalidRowsCsv(rows)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName.replace(/\.[^.]+$/, "")}_errors.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
