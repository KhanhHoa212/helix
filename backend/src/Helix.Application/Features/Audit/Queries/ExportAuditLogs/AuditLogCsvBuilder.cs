using System.Globalization;
using System.Text;
using Helix.Application.Features.Audit.DTOs;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;

namespace Helix.Application.Features.Audit.Queries.ExportAuditLogs;

/// <summary>
/// RFC 4180 CSV builder for the audit trail. Newlines are preserved inside
/// quoted fields (Excel renders them as in-cell line breaks); the UTF-8 BOM
/// keeps Vietnamese diacritics intact when opened directly in Excel.
/// </summary>
internal static class AuditLogCsvBuilder
{
    public static void AppendHeader(
        StringBuilder builder,
        ExportAuditLogsQuery filters,
        int totalCount,
        DateTimeOffset exportedAt)
    {
        builder.AppendLine("# HELIX SYSTEM AUDIT TRAIL REPORT");
        builder.AppendLine($"# Exported At (UTC): {exportedAt.UtcDateTime.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)}");
        builder.AppendLine($"# Filter Applied: {DescribeFilters(filters)}");
        builder.AppendLine($"# Total Matching Records: {totalCount}");
        builder.AppendLine("#");

        builder.AppendLine(string.Join(",",
            "Event ID", "Date & Time (UTC)", "Action", "Operator", "Target", "Modifications", "Source IP"));
    }

    public static void AppendRows(StringBuilder builder, List<AuditLogDto> items)
    {
        foreach (var row in items)
        {
            var action = AuditActionLabels.TryGetValue(row.Action, out var label) ? label : row.Action;
            var details = (row.Details ?? "—").Replace(" -> ", " → ", StringComparison.Ordinal);

            builder.AppendLine(string.Join(",",
                EscapeCsv($"#{row.Id}"),
                EscapeCsv(row.CreatedAt.UtcDateTime.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)),
                EscapeCsv(action),
                EscapeCsv(AuditLogQueryFilters.FormatOperator(row)),
                EscapeCsv(AuditLogQueryFilters.FormatTarget(row)),
                EscapeCsv(details),
                EscapeCsv(AuditLogQueryFilters.FormatIp(row.IpAddress))));
        }
    }

    public static byte[] Encode(StringBuilder builder)
    {
        // NOTE: Encoding.GetBytes() never emits the BOM preamble — it must be
        // prepended explicitly, otherwise Excel on Windows falls back to the
        // system ANSI codepage and Vietnamese diacritics render garbled.
        var encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: true);
        var preamble = encoding.GetPreamble();
        var body = encoding.GetBytes(builder.ToString());
        var result = new byte[preamble.Length + body.Length];
        Buffer.BlockCopy(preamble, 0, result, 0, preamble.Length);
        Buffer.BlockCopy(body, 0, result, preamble.Length, body.Length);
        return result;
    }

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

    private static string EscapeCsv(string? value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return "\"\"";
        }

        // OWASP CSV Formula Injection: a cell starting with =, +, -, @, Tab or
        // CR executes as a formula when opened in Excel. Leading whitespace is trimmed
        // because Excel ignores leading spaces before formula triggers.
        var sanitized = value;
        var trimmedStart = sanitized.AsSpan().TrimStart();
        if (trimmedStart.Length > 0 && trimmedStart[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            sanitized = "'" + sanitized;
        }

        return $"\"{sanitized.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";
    }
}
