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
        ["Program.Created"] = "Create program",
        ["Program.Updated"] = "Update program",
        ["Program.Archived"] = "Archive program",
        ["Program.Restored"] = "Restore program",
        ["Program.Deleted"] = "Delete program",
        ["Program.Duplicated"] = "Duplicate program",
        ["Course.Created"] = "Create course",
        ["Course.Updated"] = "Update course",
        ["Course.Archived"] = "Archive course",
        ["Course.Restored"] = "Restore course",
        ["Course.Deleted"] = "Delete course",
        ["Course.Duplicated"] = "Duplicate course",
        ["Course.AttendanceLimitChanged"] = "Change attendance limit",
        ["Class.Created"] = "Create class",
        ["Class.Updated"] = "Update class",
        ["Class.Archived"] = "Archive class",
        ["Class.Deleted"] = "Delete class",
        ["Class.Duplicated"] = "Duplicate class",
        ["Class.MentorAssigned"] = "Assign mentor to class",
        ["Class.MentorRemoved"] = "Remove mentor from class",
        ["Class.SessionsGenerated"] = "Generate class sessions",
        ["Class.TimetableRebuilt"] = "Rebuild class timetable",
        ["Enrollment.Transferred"] = "Transfer student",
        ["Enrollment.Dropped"] = "Remove student from class",
        ["User.GoogleUnlinked"] = "Unlink Google account",
        ["StudentImport.Reviewed"] = "Review import batch rows",
        ["Attendance.SheetSaved"] = "Save attendance sheet",
        ["Assignment.Created"] = "Create assignment",
        ["Assignment.StatusChanged"] = "Change assignment status",
        ["Assignment.DeadlineChanged"] = "Change assignment deadline",
        ["Assignment.Deleted"] = "Delete assignment",
        ["Grade.Graded"] = "Grade submission",
        ["Grade.Returned"] = "Return grade to student",
        ["SubmissionAiFeedback.Approved"] = "Approve AI feedback",
        ["Material.Deleted"] = "Delete material",
        ["Catalog.DetailLabelChanged"] = "Change question label",
        ["LearningEvidence.PlacementBackfilled"] = "Backfill placement evidence",
        ["LearningState.Rebuilt"] = "Rebuild learning state",
        ["StudentImport.EnrolledToClass"] = "Enroll students into class",
        ["StudentImport.Submitted"] = "Submit import",
        ["StudentImport.Approved"] = "Approve import",
        ["StudentImport.Rejected"] = "Reject import",
        ["StudentImport.Cancelled"] = "Cancel import",
        ["Session.Created"] = "Create session",
        ["Session.Rescheduled"] = "Reschedule session",
        ["Session.Cancelled"] = "Cancel session",
        ["Session.Completed"] = "Complete session",
        ["Attendance.Recorded"] = "Record attendance",
        ["Audit.Exported"] = "Export report",
    };

    private static string DescribeFilters(ExportAuditLogsQuery filters) =>
        AuditLogQueryFilters.DescribeFilters(
            filters.Action, filters.EntityType, filters.SearchTerm, filters.From, filters.To);
}
