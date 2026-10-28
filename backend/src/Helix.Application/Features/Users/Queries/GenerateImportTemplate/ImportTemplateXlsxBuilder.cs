using ClosedXML.Excel;

namespace Helix.Application.Features.Users.Queries.GenerateImportTemplate;

/// <summary>
/// Builds a styled .xlsx template for bulk student import.
/// Two sheets: "Students" (data entry) and "Instructions" (format guide).
/// Follows the same ClosedXML pattern as <see cref="Audit.Queries.ExportAuditLogs.AuditLogXlsxBuilder"/>.
/// </summary>
internal static class ImportTemplateXlsxBuilder
{
    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string FileName = "helix_student_import_template.xlsx";

    private const int MaxRows = 500;

    public static byte[] Build(bool requiresApproval = false, string? language = null)
    {
        using var workbook = new XLWorkbook();

        BuildStudentsSheet(workbook);
        BuildInstructionsSheet(workbook, requiresApproval, string.Equals(language, "vi", StringComparison.OrdinalIgnoreCase));

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }

    private static void BuildStudentsSheet(XLWorkbook workbook)
    {
        var sheet = workbook.Worksheets.Add("Students");

        // ── Header row ────────────────────────────────────────────────
        string[] headers = ["Full Name *", "Email *", "Phone"];

        for (var col = 0; col < headers.Length; col++)
        {
            var cell = sheet.Cell(1, col + 1);
            cell.Value = headers[col];
            cell.Style.Font.SetBold().Font.SetFontColor(XLColor.White);
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml("#1D4ED8"));
            cell.Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin);
            cell.Style.Border.SetOutsideBorderColor(XLColor.FromHtml("#BFDBFE"));
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        }

        // ── Sample data rows (2 examples to guide the admin) ──────────
        var samples = new[]
        {
            ("Nguyen Van A", "nguyenvana@example.com", "0901234567"),
            ("Tran Thi B", "tranthib@example.com", "+84912345678"),
        };

        for (var i = 0; i < samples.Length; i++)
        {
            var row = i + 2;
            sheet.Cell(row, 1).Value = samples[i].Item1;
            sheet.Cell(row, 2).Value = samples[i].Item2;
            sheet.Cell(row, 3).Value = samples[i].Item3;

            // Light fill to indicate these are examples
            for (var col = 1; col <= headers.Length; col++)
            {
                sheet.Cell(row, col).Style.Font.SetFontColor(XLColor.FromHtml("#9CA3AF"));
                sheet.Cell(row, col).Style.Font.SetItalic();
            }
        }

        // ── Column widths ─────────────────────────────────────────────
        sheet.Column(1).Width = 30; // Full Name
        sheet.Column(2).Width = 40; // Email
        sheet.Column(3).Width = 20; // Phone

        // ── Freeze header ─────────────────────────────────────────────
        sheet.SheetView.FreezeRows(1);
        sheet.Range(1, 1, 1, headers.Length).SetAutoFilter();
    }

    private static void BuildInstructionsSheet(XLWorkbook workbook, bool requiresApproval, bool vietnamese)
    {
        var sheet = workbook.Worksheets.Add("Instructions");

        string T(string text) => vietnamese ? ImportTemplateVietnamese.Translate(text) : text;
        var row = 1;
        void AddLine(string text, bool bold = false, string? color = null)
        {
            var cell = sheet.Cell(row, 1);
            cell.Value = T(text);
            if (bold) cell.Style.Font.SetBold();
            if (color != null) cell.Style.Font.SetFontColor(XLColor.FromHtml(color));
            row++;
        }

        AddLine("HELIX — Student Import Template Instructions", bold: true);
        row++;
        AddLine("GENERAL RULES", bold: true, color: "#1D4ED8");
        AddLine("• Enter student data in the 'Students' sheet only.");
        AddLine("• Do NOT rename, reorder, or delete the column headers.");
        AddLine("• Delete the 2 sample rows before importing your data.");
        AddLine($"• Maximum {MaxRows} rows per import.");
        AddLine(requiresApproval
            ? "• Student accounts are created only after a Coordinator or Admin approves the entire list."
            : "• All imported students will receive role = Student and status = Pending.");
        AddLine(requiresApproval
            ? "• Activation emails are queued after approval. Contact an Admin if an email needs to be resent."
            : "• Each student will receive an activation email to set up their password.");
        row++;
        AddLine("COLUMN DETAILS", bold: true, color: "#1D4ED8");
        row++;

        // Table header
        string[] tableHeaders = ["Column", "Required", "Rules", "Example"];
        for (var col = 0; col < tableHeaders.Length; col++)
        {
            var cell = sheet.Cell(row, col + 1);
            cell.Value = T(tableHeaders[col]);
            cell.Style.Font.SetBold();
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml("#EFF6FF"));
        }
        row++;

        // Full Name
        sheet.Cell(row, 1).Value = "Full Name";
        sheet.Cell(row, 2).Value = T("Yes");
        sheet.Cell(row, 3).Value = T("1–150 characters. Cannot be empty.");
        sheet.Cell(row, 4).Value = "Nguyen Van A";
        row++;

        // Email
        sheet.Cell(row, 1).Value = "Email";
        sheet.Cell(row, 2).Value = T("Yes");
        sheet.Cell(row, 3).Value = T("Valid email format. Max 150 chars. Must be unique (not already in system and not duplicated in file).");
        sheet.Cell(row, 4).Value = "student@example.com";
        row++;

        // Phone
        sheet.Cell(row, 1).Value = "Phone";
        sheet.Cell(row, 2).Value = T("No");
        sheet.Cell(row, 3).Value = T("Vietnamese format (0901234567) or international (+84901234567). Max 20 chars.");
        sheet.Cell(row, 4).Value = "0901234567";
        row++;

        row++;
        AddLine("WHAT HAPPENS AFTER IMPORT?", bold: true, color: "#1D4ED8");
        AddLine(requiresApproval
            ? "1. The Hope School representative uploads this file on the Student Import page."
            : "1. Admin uploads this file on the Bulk Import page.");
        AddLine("2. System validates every row and shows a preview.");
        AddLine(requiresApproval
            ? "3. Correct every error before submitting the entire list for review. Emails must also be absent from other pending lists."
            : "3. Admin reviews errors (if any) and confirms import for valid rows.");
        AddLine(requiresApproval
            ? "4. A Coordinator or Admin reviews the whole list. Approval creates accounts where needed; existing accounts are not duplicated. Rejection creates no accounts."
            : "4. System creates student accounts with status = Pending.");
        AddLine(requiresApproval
            ? "5. Activation emails are queued for new accounts after approval. Students use the link to set their password. Contact an Admin if an email has not arrived."
            : "5. Each student receives an activation email with a link to set their password.");
        AddLine("6. Student clicks the link, sets a password, and the account becomes Active.");

        // Column widths
        sheet.Column(1).Width = 15;
        sheet.Column(2).Width = 12;
        sheet.Column(3).Width = 80;
        sheet.Column(4).Width = 25;
    }
}
