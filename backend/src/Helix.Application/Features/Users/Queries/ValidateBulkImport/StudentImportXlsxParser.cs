using ClosedXML.Excel;
using Helix.Application.Features.Users.DTOs;

namespace Helix.Application.Features.Users.Queries.ValidateBulkImport;

/// <summary>
/// Reads the "Students" sheet from an uploaded .xlsx file and extracts raw row data.
/// Validates file structure (header names, max rows) but NOT business rules —
/// those are checked by the query handler which has access to the database.
/// </summary>
internal static class StudentImportXlsxParser
{
    public const int MaxRows = 500;

    private static readonly string[] ExpectedHeaders = ["Full Name *", "Email *", "Phone"];

    /// <summary>
    /// Parses the uploaded file stream into raw row DTOs.
    /// Returns a file-level error string if the file is structurally invalid.
    /// </summary>
    public static (List<ImportRowDto>? Rows, string? FileError) Parse(Stream fileStream) => Parse(fileStream, out _);

    public static (List<ImportRowDto>? Rows, string? FileError) Parse(Stream fileStream, out string? code)
        => Parse(fileStream, out code, out _);

    public static (List<ImportRowDto>? Rows, string? FileError) Parse(Stream fileStream, out string? code, out int? headerColumn)
    {
        code = null;
        headerColumn = null;
        XLWorkbook workbook;
        try
        {
            workbook = new XLWorkbook(fileStream);
        }
        catch (Exception)
        {
            code = "IMPORT_FILE_INVALID";
            return (null, "The uploaded file is not a valid Excel (.xlsx) file.");
        }

        using (workbook)
        {
            if (!workbook.TryGetWorksheet("Students", out var sheet))
            {
                code = "IMPORT_FILE_SHEET";
                return (null, "The file must contain a sheet named 'Students'. Please use the provided template.");
            }

            // ── Validate headers ──────────────────────────────────────────
            for (var col = 0; col < ExpectedHeaders.Length; col++)
            {
                var actual = sheet.Cell(1, col + 1).GetString().Trim();
                if (!string.Equals(actual, ExpectedHeaders[col], StringComparison.OrdinalIgnoreCase))
                {
                    code = "IMPORT_FILE_HEADERS";
                    headerColumn = col + 1;
                    return (null, $"Column {col + 1} header must be '{ExpectedHeaders[col]}' but found '{actual}'. Please use the provided template.");
                }
            }

            // ── Scan and extract non-empty student rows ───────────────────
            var lastRow = sheet.LastRowUsed()?.RowNumber() ?? 1;
            if (lastRow <= 1)
            {
                code = "IMPORT_FILE_EMPTY";
                return (null, "File không có dòng dữ liệu học viên nào. Vui lòng thêm dữ liệu học viên từ dòng 2 trở đi.");
            }

            var rows = new List<ImportRowDto>();

            for (var rowIdx = 2; rowIdx <= lastRow; rowIdx++)
            {
                var fullName = sheet.Cell(rowIdx, 1).GetString().Trim();
                var email = sheet.Cell(rowIdx, 2).GetString().Trim();
                var phone = sheet.Cell(rowIdx, 3).GetString().Trim();

                // Skip completely empty rows
                if (string.IsNullOrWhiteSpace(fullName) &&
                    string.IsNullOrWhiteSpace(email) &&
                    string.IsNullOrWhiteSpace(phone))
                {
                    continue;
                }

                // Skip any disclaimer / note / footer row that starts with ⚠ or Note
                if (fullName.StartsWith('⚠') || fullName.StartsWith("Note:", StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                rows.Add(new ImportRowDto(
                    RowNumber: rowIdx,
                    FullName: string.IsNullOrWhiteSpace(fullName) ? null : fullName,
                    Email: string.IsNullOrWhiteSpace(email) ? null : email.ToLowerInvariant(),
                    Phone: string.IsNullOrWhiteSpace(phone) ? null : phone,
                    IsValid: true, // placeholder — handler sets real validity
                    Errors: []));
            }

            if (rows.Count == 0)
            {
                code = "IMPORT_FILE_EMPTY";
                return (null, "File không có dòng dữ liệu học viên nào sau khi bỏ qua các dòng trống.");
            }

            // Extreme ceiling to prevent memory issues with massive files (e.g. > 2000 rows)
            if (rows.Count > 2000)
            {
                code = "IMPORT_FILE_ROWS";
                return (null, $"File chứa quá nhiều dữ liệu ({rows.Count} dòng). Vui lòng giới hạn file tối đa 500 học viên cho mỗi lần import.");
            }

            return (rows, null);
        }
    }
}
