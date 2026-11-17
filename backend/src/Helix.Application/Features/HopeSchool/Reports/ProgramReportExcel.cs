using ClosedXML.Excel;
using Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;

namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>Writes a <see cref="ProgramReportDto"/> (whole program or one class) as an Excel workbook.</summary>
public static class ProgramReportExcel
{
    private const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public static HopeSchoolExportFile Build(ProgramReportDto report, string? language, string fileName)
    {
        var vi = string.Equals(language, "vi", StringComparison.OrdinalIgnoreCase);
        string[] headers = vi
            ? ["Lớp", "Khóa học", "Học viên", "Có mặt", "Đi muộn", "Vắng", "Có phép", "Chưa điểm danh", "Tỉ lệ chuyên cần", "Bài tập đến hạn", "Đã nộp", "Tỉ lệ nộp bài", "Số buổi được nghỉ (20%)", "Nghỉ quá 20%", "Học viên Hope"]
            : ["Class", "Course", "Student", "Present", "Late", "Absent", "Excused", "Not recorded", "Attendance rate", "Assignments due", "Submitted", "Completion rate", "Absences allowed (20%)", "Over 20% absences", "Hope student"];
        var yes = vi ? "Có" : "Yes";
        var no = vi ? "Không" : "No";
        var classTotal = vi ? "Tổng lớp" : "Class total";

        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add(vi ? "Bao cao" : "Report");
        sheet.Cell(1, 1).SetValue(report.ProgramName);
        sheet.Cell(1, 1).Style.Font.SetBold().Font.SetFontSize(13);
        sheet.Cell(2, 1).SetValue($"{(vi ? "Tạo lúc" : "Generated")}: {report.GeneratedAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC");
        var headerRow = 4;
        for (var col = 0; col < headers.Length; col++)
        {
            var cell = sheet.Cell(headerRow, col + 1);
            cell.SetValue(headers[col]);
            cell.Style.Font.SetBold().Font.SetFontColor(XLColor.White);
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml("#0C4A7A"));
        }

        var row = headerRow + 1;
        foreach (var cls in report.Classes)
        {
            Write(sheet, row, cls.ClassName, cls.CourseName, $"{classTotal} ({cls.Students.Count})", cls.Attendance, cls.Assignments);
            // Class row: how many students are over the absence allowance.
            sheet.Cell(row, 14).SetValue(cls.StudentsOverAbsenceLimit);
            sheet.Cell(row, 15).SetValue(cls.HopeStudents);
            sheet.Row(row).Style.Font.SetBold();
            sheet.Row(row).Style.Fill.SetBackgroundColor(XLColor.FromHtml("#EFF8FE"));
            row++;
            foreach (var student in cls.Students)
            {
                Write(sheet, row, cls.ClassName, cls.CourseName, student.FullName, student.Attendance, student.Assignments);
                sheet.Cell(row, 13).SetValue(student.Absence.AllowedAbsences);
                sheet.Cell(row, 14).SetValue(student.Absence.ExceedsLimit ? yes : no);
                if (student.Absence.ExceedsLimit)
                    sheet.Cell(row, 14).Style.Font.SetFontColor(XLColor.FromHtml("#B91C1C"));
                sheet.Cell(row, 15).SetValue(student.IsHopeStudent ? yes : no);
                row++;
            }
        }

        sheet.SheetView.FreezeRows(headerRow);
        sheet.Columns(1, headers.Length).AdjustToContents(headerRow, Math.Min(row, headerRow + 200));
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return new HopeSchoolExportFile(stream.ToArray(), ContentType, fileName);
    }

    private static void Write(IXLWorksheet sheet, int row, string className, string courseName, string who,
        AttendanceFigures attendance, AssignmentFigures assignments)
    {
        sheet.Cell(row, 1).SetValue(className);
        sheet.Cell(row, 2).SetValue(courseName);
        sheet.Cell(row, 3).SetValue(who);
        sheet.Cell(row, 4).SetValue(attendance.Present);
        sheet.Cell(row, 5).SetValue(attendance.Late);
        sheet.Cell(row, 6).SetValue(attendance.Absent);
        sheet.Cell(row, 7).SetValue(attendance.Excused);
        sheet.Cell(row, 8).SetValue(attendance.NotRecorded);
        SetRate(sheet.Cell(row, 9), attendance.Rate);
        sheet.Cell(row, 10).SetValue(assignments.Due);
        sheet.Cell(row, 11).SetValue(assignments.Submitted);
        SetRate(sheet.Cell(row, 12), assignments.CompletionRate);
    }

    private static void SetRate(IXLCell cell, decimal? rate)
    {
        if (rate is null) { cell.SetValue("—"); return; }
        cell.SetValue(rate.Value);
        cell.Style.NumberFormat.Format = "0%";
    }
}
