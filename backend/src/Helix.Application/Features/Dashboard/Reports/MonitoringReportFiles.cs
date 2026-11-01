using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using ClosedXML.Excel;
namespace Helix.Application.Features.Dashboard.Reports;

public static class MonitoringReportFiles
{
    static string Text(object? value) => value is JsonElement e ? e.ValueKind is JsonValueKind.Null ? "" : e.ToString() : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
    // Protect CSV consumers that interpret formula-looking text. Leading whitespace is significant too.
    public static string CsvCell(object? value)
    {
        var text = Text(value); var check = text.TrimStart();
        if (check.Length > 0 && "=+-@".Contains(check[0]) || text.StartsWith('\t') || text.StartsWith('\r')) text = "'" + text;
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }
    static bool Vi(MonitoringReportData d) => d.Language == "vi";
    public static byte[] Workbook(MonitoringReportData d)
    {
        using var book = new XLWorkbook();
        foreach (var table in d.Tables)
        {
            var sheet = book.AddWorksheet((Vi(d) ? table.Vi : table.En)[..Math.Min(31, (Vi(d) ? table.Vi : table.En).Length)]);
            for (int c = 0; c < table.Columns.Count; c++) sheet.Cell(1, c + 1).Value = Vi(d) ? table.Columns[c].Vi : table.Columns[c].En;
            for (int r = 0; r < table.Rows.Count; r++) for (int c = 0; c < table.Columns.Count; c++)
            {
                var cell = sheet.Cell(r + 2, c + 1); var text = Text(table.Rows[r][c]); if (text.Length == 0) continue;
                switch (table.Columns[c].Type)
                {
                    case "number": if (double.TryParse(text, CultureInfo.InvariantCulture, out var number)) cell.Value = number; break;
                    case "date": if (DateOnly.TryParse(text, CultureInfo.InvariantCulture, out var date)) { cell.Value = date.ToDateTime(TimeOnly.MinValue); cell.Style.DateFormat.Format = "dd/mm/yyyy"; } break;
                    case "datetime": if (DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, out var instant)) { cell.Value = instant.ToOffset(TimeSpan.FromHours(7)).DateTime; cell.Style.DateFormat.Format = "dd/mm/yyyy hh:mm"; } break;
                    default: if (text.Length > 32767) throw new Helix.Application.Common.Exceptions.ValidationException("Report", "A report cell exceeds the spreadsheet limit. Narrow the scope.", "MONITORING_REPORT_LIMIT"); cell.Value = text; break;
                }
            }
            sheet.Row(1).Style.Font.Bold = true; sheet.SheetView.FreezeRows(1);
            if (table.Rows.Count > 0) sheet.Range(1, 1, table.Rows.Count + 1, table.Columns.Count).SetAutoFilter();
            sheet.Columns().Width = 24; sheet.Column(1).Width = 20;
        }
        using var result = new MemoryStream(); book.SaveAs(result); return result.ToArray();
    }
    public static byte[] CsvArchive(MonitoringReportData d)
    {
        using var output = new MemoryStream();
        using (var zip = new ZipArchive(output, ZipArchiveMode.Create, true)) foreach (var table in d.Tables)
        {
            var entry = zip.CreateEntry(table.Key + ".csv"); using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(true));
            writer.WriteLine(string.Join(",", table.Columns.Select(c => CsvCell(Vi(d) ? c.Vi : c.En))));
            foreach (var row in table.Rows) writer.WriteLine(string.Join(",", row.Select((v, i) => CsvCell(table.Columns[i].Type == "datetime" && DateTimeOffset.TryParse(Text(v), out var t) ? t.ToOffset(TimeSpan.FromHours(7)).ToString("yyyy-MM-dd HH:mm:ss zzz", CultureInfo.InvariantCulture) : v))));
        }
        return output.ToArray();
    }
}
