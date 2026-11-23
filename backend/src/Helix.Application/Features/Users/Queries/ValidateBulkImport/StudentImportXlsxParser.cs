using System.IO.Compression;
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

    /// <summary>
    /// Ceiling on the decompressed size of the whole .xlsx package. The template with 500 rows expands to
    /// well under 2 MB; a 5 MB upload can expand to gigabytes (a "zip bomb"), and ClosedXML loads the
    /// whole decompressed workbook into memory, so the package is measured before it is opened.
    /// </summary>
    internal const long MaxDecompressedBytes = 50L * 1024 * 1024;

    /// <summary>The template has about a dozen parts; thousands of entries are not a student list.</summary>
    internal const int MaxPackageEntries = 1000;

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

        if (!IsWithinPackageLimits(fileStream))
        {
            code = "IMPORT_FILE_INVALID";
            return (null, "The uploaded file is not a valid Excel (.xlsx) file.");
        }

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

    /// <summary>
    /// Decompresses every entry and counts the bytes actually produced, stopping at
    /// <see cref="MaxDecompressedBytes"/>. The sizes declared in the zip directory are written by the
    /// uploader and can lie, so they are not trusted. Work is bounded by the ceiling, not by the input.
    /// Leaves the stream at its original position for the real parse. A stream that is not a zip
    /// passes here and is reported as invalid by ClosedXML.
    /// </summary>
    internal static bool IsWithinPackageLimits(Stream fileStream)
    {
        if (!fileStream.CanSeek)
        {
            // Every caller passes a buffered upload stream; refuse rather than read it twice.
            return false;
        }

        var start = fileStream.Position;
        try
        {
            using var package = new ZipArchive(fileStream, ZipArchiveMode.Read, leaveOpen: true);
            if (package.Entries.Count > MaxPackageEntries)
            {
                return false;
            }

            var buffer = new byte[81920];
            long total = 0;
            foreach (var entry in package.Entries)
            {
                using var content = entry.Open();
                int read;
                while ((read = content.Read(buffer, 0, buffer.Length)) > 0)
                {
                    total += read;
                    if (total > MaxDecompressedBytes)
                    {
                        return false;
                    }
                }
            }

            return true;
        }
        catch (InvalidDataException)
        {
            // Not a zip, or a corrupt one: let the workbook parser report the invalid file.
            return true;
        }
        finally
        {
            fileStream.Position = start;
        }
    }
}
