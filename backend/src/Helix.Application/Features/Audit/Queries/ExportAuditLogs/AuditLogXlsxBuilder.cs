using ClosedXML.Excel;
using Helix.Application.Features.Audit.DTOs;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;

namespace Helix.Application.Features.Audit.Queries.ExportAuditLogs;

/// <summary>
/// Formatted Excel workbook for the audit trail: preset column widths,
/// styled header, frozen panes and AutoFilter so admins never resize manually.
/// </summary>
internal static class AuditLogXlsxBuilder
{
    public static byte[] Build(
        List<AuditLogDto> items,
        ExportAuditLogsQuery filters,
        int totalCount,
        DateTimeOffset exportedAt)
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add("Audit Trail");

        sheet.Cell(1, 1).Value = "HELIX SYSTEM AUDIT TRAIL REPORT";
        sheet.Cell(1, 1).Style.Font.SetBold().Font.SetFontSize(14);
        sheet.Cell(2, 1).Value = $"Exported At (UTC): {exportedAt.UtcDateTime:dd/MM/yyyy HH:mm}";
        sheet.Cell(3, 1).Value = $"Filter Applied: {DescribeFilters(filters)}";
        sheet.Cell(4, 1).Value = $"Total Matching Records: {totalCount}";

        const int headerRow = 6;
        string[] headers =
        [
            "Event ID", "Date & Time (UTC)", "Action", "Operator", "Target", "Modifications", "Source IP",
        ];
        for (var col = 0; col < headers.Length; col++)
        {
            var cell = sheet.Cell(headerRow, col + 1);
            cell.Value = headers[col];
            cell.Style.Font.SetBold().Font.SetFontColor(XLColor.White);
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml("#1D4ED8"));
            cell.Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin);
            cell.Style.Border.SetOutsideBorderColor(XLColor.FromHtml("#BFDBFE"));
        }

        var row = headerRow + 1;
        foreach (var item in items)
        {
            sheet.Cell(row, 1).Value = $"#{item.Id}";
            var dateCell = sheet.Cell(row, 2);
            dateCell.Value = item.CreatedAt.UtcDateTime;
            dateCell.Style.DateFormat.Format = "dd/mm/yyyy hh:mm";
            sheet.Cell(row, 3).Value = AuditActionLabels.TryGetValue(item.Action, out var label) ? label : item.Action;
            sheet.Cell(row, 4).Value = AuditLogQueryFilters.FormatOperator(item);
            sheet.Cell(row, 5).Value = AuditLogQueryFilters.FormatTarget(item);
            var detailsCell = sheet.Cell(row, 6);
            detailsCell.Value = (item.Details ?? "—").Replace(" -> ", " → ", StringComparison.Ordinal);
            detailsCell.Style.Alignment.WrapText = true;
            sheet.Cell(row, 7).Value = AuditLogQueryFilters.FormatIp(item.IpAddress);
            row++;
        }

        // Preset widths (characters) so the sheet is readable without manual resizing.
        double[] widths = [12, 20, 16, 30, 30, 80, 20];
        for (var col = 0; col < widths.Length; col++)
        {
            sheet.Column(col + 1).Width = widths[col];
        }

        sheet.SheetView.FreezeRows(headerRow);
        sheet.Range(headerRow, 1, headerRow, headers.Length).SetAutoFilter();

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }

    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private static readonly Dictionary<string, string> AuditActionLabels = new()
    {
        ["User.Created"] = "Create account",
        ["User.Updated"] = "Update account",
        ["User.RoleChanged"] = "Change role",
        ["User.StatusChanged"] = "Change status",
        ["User.BulkImported"] = "Bulk import accounts",
        ["User.ActivationResent"] = "Resend activation",
        ["Attendance.Recorded"] = "Record attendance",
        ["Course.AttendanceLimitChanged"] = "Change attendance limit",
        ["Enrollment.Transferred"] = "Transfer student",
        ["StudentImport.EnrolledToClass"] = "Enroll students into class",
        ["StudentImport.Submitted"] = "Submit import",
        ["StudentImport.Approved"] = "Approve import",
        ["StudentImport.Rejected"] = "Reject import",
        ["StudentImport.Cancelled"] = "Cancel import",
        ["Class.TimetableRebuilt"] = "Rebuild class timetable",
        ["Session.Cancelled"] = "Cancel session",
        ["Session.Completed"] = "Complete session",
        ["Audit.Exported"] = "Export report",
    };

    private static string DescribeFilters(ExportAuditLogsQuery filters) =>
        AuditLogQueryFilters.DescribeFilters(
            filters.Action, filters.EntityType, filters.SearchTerm, filters.From, filters.To);
}
