using ClosedXML.Excel;

namespace Helix.Application.Features.Users.Queries.GenerateImportTemplate;

/// <summary>
/// Builds a styled .xlsx template for bulk student import.
/// Two sheets: "Students" (data entry) and "Instructions" (format guide).
/// Follows HELIX design tokens (#0D79C7 brand blue, Segoe UI typography, generous row padding).
/// </summary>
internal static class ImportTemplateXlsxBuilder
{
    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string FileName = "helix_student_import_template.xlsx";

    private const int MaxRows = 500;
    private const string BrandBlue = "#0D79C7";
    private const string BrandBlueLight = "#EFF8FE";
    private const string BrandBlueBorder = "#BFDBFE";
    private const string BrandNavyText = "#0C4A7A";
    private const string DarkInk = "#0F172A";
    private const string SlateText = "#334155";
    private const string MutedSlate = "#64748B";
    private const string SampleZebraFill = "#F8FAFC";
    private const string BorderGray = "#E2E8F0";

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
        sheet.Row(1).Height = 28;

        for (var col = 0; col < headers.Length; col++)
        {
            var cell = sheet.Cell(1, col + 1);
            cell.Value = headers[col];
            cell.Style.Font.SetFontName("Segoe UI").Font.SetBold().Font.SetFontSize(11).Font.SetFontColor(XLColor.White);
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml(BrandBlue));
            cell.Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin);
            cell.Style.Border.SetOutsideBorderColor(XLColor.FromHtml(BrandBlueBorder));
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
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
            sheet.Row(row).Height = 22;

            var c1 = sheet.Cell(row, 1);
            c1.Value = samples[i].Item1;
            c1.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;

            var c2 = sheet.Cell(row, 2);
            c2.Value = samples[i].Item2;
            c2.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;

            var c3 = sheet.Cell(row, 3);
            c3.Value = samples[i].Item3;
            c3.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

            // Soft zebra background and readable muted styling
            for (var col = 1; col <= headers.Length; col++)
            {
                var cell = sheet.Cell(row, col);
                cell.Style.Font.SetFontName("Segoe UI").Font.SetFontSize(10.5);
                cell.Style.Font.SetFontColor(XLColor.FromHtml(MutedSlate));
                cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml(SampleZebraFill));
                cell.Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin);
                cell.Style.Border.SetOutsideBorderColor(XLColor.FromHtml(BorderGray));
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
        }

        // ── Column widths ─────────────────────────────────────────────
        sheet.Column(1).Width = 32; // Full Name
        sheet.Column(2).Width = 42; // Email
        sheet.Column(3).Width = 22; // Phone

        // ── Freeze header ─────────────────────────────────────────────
        sheet.SheetView.FreezeRows(1);
        sheet.Range(1, 1, 1, headers.Length).SetAutoFilter();
    }

    private static void BuildInstructionsSheet(XLWorkbook workbook, bool requiresApproval, bool vietnamese)
    {
        var sheet = workbook.Worksheets.Add("Instructions");

        string T(string text) => vietnamese ? ImportTemplateVietnamese.Translate(text) : text;
        var row = 1;

        void AddTitle(string text)
        {
            var cell = sheet.Cell(row, 1);
            cell.Value = T(text);
            cell.Style.Font.SetFontName("Segoe UI").Font.SetBold().Font.SetFontSize(14).Font.SetFontColor(XLColor.FromHtml(DarkInk));
            sheet.Row(row).Height = 26;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            row++;
        }

        void AddSectionHeader(string text)
        {
            var cell = sheet.Cell(row, 1);
            cell.Value = T(text);
            cell.Style.Font.SetFontName("Segoe UI").Font.SetBold().Font.SetFontSize(11).Font.SetFontColor(XLColor.FromHtml(BrandBlue));
            sheet.Row(row).Height = 22;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            row++;
        }

        void AddBullet(string text)
        {
            var cell = sheet.Cell(row, 1);
            cell.Value = T(text);
            cell.Style.Font.SetFontName("Segoe UI").Font.SetFontSize(10).Font.SetFontColor(XLColor.FromHtml(SlateText));
            sheet.Row(row).Height = 20;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            row++;
        }

        AddTitle("HELIX — Student Import Template Instructions");
        row++;

        AddSectionHeader("GENERAL RULES");
        AddBullet("• Enter student data in the 'Students' sheet only.");
        AddBullet("• Do NOT rename, reorder, or delete the column headers.");
        AddBullet("• Delete the 2 sample rows before importing your data.");
        AddBullet($"• Maximum {MaxRows} rows per import.");
        AddBullet(requiresApproval
            ? "• Student accounts are created only after a Coordinator or Admin approves the entire list."
            : "• All imported students will receive role = Student and status = Pending.");
        AddBullet(requiresApproval
            ? "• Activation emails are queued after approval. Contact an Admin if an email needs to be resent."
            : "• Each student will receive an activation email to set up their password.");
        row++;

        AddSectionHeader("COLUMN DETAILS");
        row++;

        // Table header
        string[] tableHeaders = ["Column", "Required", "Rules", "Example"];
        sheet.Row(row).Height = 24;
        for (var col = 0; col < tableHeaders.Length; col++)
        {
            var cell = sheet.Cell(row, col + 1);
            cell.Value = T(tableHeaders[col]);
            cell.Style.Font.SetFontName("Segoe UI").Font.SetBold().Font.SetFontSize(10.5).Font.SetFontColor(XLColor.FromHtml(BrandNavyText));
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml(BrandBlueLight));
            cell.Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin);
            cell.Style.Border.SetOutsideBorderColor(XLColor.FromHtml(BrandBlueBorder));
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            if (col == 1) cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        }
        row++;

        // Table data definitions
        var details = new[]
        {
            ("Full Name", "Yes", "1–150 characters. Cannot be empty.", "Nguyen Van A"),
            ("Email", "Yes", "Valid email format. Max 150 chars. Must be unique (not already in system and not duplicated in file).", "student@example.com"),
            ("Phone", "No", "Vietnamese format (0901234567) or international (+84901234567). Max 20 chars.", "0901234567"),
        };

        foreach (var (colName, req, rules, eg) in details)
        {
            sheet.Row(row).Height = 22;

            var c1 = sheet.Cell(row, 1);
            c1.Value = colName;
            c1.Style.Font.SetFontName("Segoe UI").Font.SetBold().Font.SetFontSize(10).Font.SetFontColor(XLColor.FromHtml(DarkInk));

            var c2 = sheet.Cell(row, 2);
            var isYes = req == "Yes";
            c2.Value = T(req);
            c2.Style.Font.SetFontName("Segoe UI").Font.SetFontSize(10).Font.SetFontColor(XLColor.FromHtml(isYes ? BrandBlue : MutedSlate));
            if (isYes) c2.Style.Font.SetBold();
            c2.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

            var c3 = sheet.Cell(row, 3);
            c3.Value = T(rules);
            c3.Style.Font.SetFontName("Segoe UI").Font.SetFontSize(10).Font.SetFontColor(XLColor.FromHtml(SlateText));

            var c4 = sheet.Cell(row, 4);
            c4.Value = eg;
            c4.Style.Font.SetFontName("Segoe UI").Font.SetFontSize(10).Font.SetFontColor(XLColor.FromHtml(MutedSlate));

            for (var col = 1; col <= 4; col++)
            {
                var cell = sheet.Cell(row, col);
                cell.Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin);
                cell.Style.Border.SetOutsideBorderColor(XLColor.FromHtml(BorderGray));
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
            row++;
        }

        row++;
        AddSectionHeader("WHAT HAPPENS AFTER IMPORT?");
        AddBullet(requiresApproval
            ? "1. The Hope School representative uploads this file on the Student Import page."
            : "1. Admin uploads this file on the Bulk Import page.");
        AddBullet("2. System validates every row and shows a preview.");
        AddBullet(requiresApproval
            ? "3. Correct every error before submitting the entire list for review. Emails must also be absent from other pending lists."
            : "3. Admin reviews errors (if any) and confirms import for valid rows.");
        AddBullet(requiresApproval
            ? "4. A Coordinator or Admin reviews the whole list. Approval creates accounts where needed; existing accounts are not duplicated. Rejection creates no accounts."
            : "4. System creates student accounts with status = Pending.");
        AddBullet(requiresApproval
            ? "5. Activation emails are queued for new accounts after approval. Students use the link to set their password. Contact an Admin if an email has not arrived."
            : "5. Each student receives an activation email with a link to set their password.");
        AddBullet("6. Student clicks the link, sets a password, and the account becomes Active.");

        // Column widths
        sheet.Column(1).Width = 18;
        sheet.Column(2).Width = 14;
        sheet.Column(3).Width = 85;
        sheet.Column(4).Width = 28;
    }
}
