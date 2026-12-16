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
        builder.AppendLine("# BÁO CÁO NHẬT KÝ KIỂM TOÁN HỆ THỐNG HELIX");
        builder.AppendLine($"# Thời điểm xuất (UTC): {exportedAt.UtcDateTime.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)}");
        builder.AppendLine($"# Bộ lọc áp dụng: {DescribeFilters(filters)}");
        builder.AppendLine($"# Tổng số bản ghi khớp: {totalCount}");
        builder.AppendLine("#");

        builder.AppendLine(string.Join(",",
            "Mã sự kiện", "Thời gian (UTC)", "Thao tác", "Người thực hiện", "Đối tượng", "Nội dung thay đổi", "IP nguồn"));
    }

    public static void AppendRows(StringBuilder builder, List<AuditLogDto> items)
    {
        foreach (var row in items)
        {
            var action = AuditActionLabels.Resolve(row.Action);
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

    private static string DescribeFilters(ExportAuditLogsQuery filters) =>
        AuditLogQueryFilters.DescribeFilters(
            filters.Action, filters.EntityType, filters.SearchTerm, filters.From, filters.To,
            filters.ExcludeSignIns);

    internal static string EscapeCsv(string? value)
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
