using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Reports;

public sealed record GetSharedProgramReportsQuery : IRequest<IReadOnlyList<SharedProgramReportDto>>;

public sealed record GetProgramReportQuery(long ProgramId) : IRequest<ProgramReportDto>;

public sealed record ExportProgramReportQuery(long ProgramId, string? Language = null) : IRequest<HopeSchoolExportFile>;

/// <summary>Programs whose report a coordinator shared (Active or Completed only). Bounded option list.</summary>
public class GetSharedProgramReportsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetSharedProgramReportsQuery, IReadOnlyList<SharedProgramReportDto>>
{
    public async Task<IReadOnlyList<SharedProgramReportDto>> Handle(GetSharedProgramReportsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view Hope School reports.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        return await BuildQuery(context).ToListAsync(cancellationToken);
    }

    public static IQueryable<SharedProgramReportDto> BuildQuery(IApplicationDbContext context)
    {
        var hopeIds = HopeSchoolStudentScope.StudentIds(context);
        return context.Programs.AsNoTracking()
            .Where(p => p.ShareReportWithHopeSchool
                && (p.Status == ProgramStatus.Active || p.Status == ProgramStatus.Completed))
            .OrderBy(p => p.Status == ProgramStatus.Active ? 0 : 1)
            .ThenBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Select(p => new SharedProgramReportDto(
                p.Id,
                p.Name,
                p.Status.ToString(),
                p.StartDate,
                p.EndDate,
                p.HopeSchoolLink,
                p.Courses.SelectMany(c => c.Classes)
                    .Count(cl => cl.Status != ClassStatus.Archived
                        && cl.Enrollments.Any(e => e.Status == EnrollmentStatus.Active && hopeIds.Contains(e.StudentId))),
                p.Courses.SelectMany(c => c.Classes)
                    .Where(cl => cl.Status != ClassStatus.Archived)
                    .SelectMany(cl => cl.Enrollments)
                    .Where(e => e.Status == EnrollmentStatus.Active && hopeIds.Contains(e.StudentId))
                    .Select(e => e.StudentId)
                    .Distinct()
                    .Count()));
    }
}

public class GetProgramReportQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetProgramReportQuery, ProgramReportDto>
{
    public async Task<ProgramReportDto> Handle(GetProgramReportQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var program = await HopeSchoolProgramReportBuilder.LoadVisibleProgramAsync(context, actor, request.ProgramId, cancellationToken);
        return await HopeSchoolProgramReportBuilder.BuildAsync(context, program, clock.UtcNow, cancellationToken);
    }
}

/// <summary>Excel copy of the report: one summary row per class, then one row per Hope student.</summary>
public class ExportProgramReportQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<ExportProgramReportQuery, HopeSchoolExportFile>
{
    private const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public async Task<HopeSchoolExportFile> Handle(ExportProgramReportQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var program = await HopeSchoolProgramReportBuilder.LoadVisibleProgramAsync(context, actor, request.ProgramId, cancellationToken);
        var report = await HopeSchoolProgramReportBuilder.BuildAsync(context, program, clock.UtcNow, cancellationToken);

        var vi = string.Equals(request.Language, "vi", StringComparison.OrdinalIgnoreCase);
        string[] headers = vi
            ? ["Lớp", "Khóa học", "Học viên", "Có mặt", "Đi muộn", "Vắng", "Có phép", "Chưa điểm danh", "Tỉ lệ chuyên cần", "Bài tập đến hạn", "Đã nộp", "Tỉ lệ nộp bài"]
            : ["Class", "Course", "Student", "Present", "Late", "Absent", "Excused", "Not recorded", "Attendance rate", "Assignments due", "Submitted", "Completion rate"];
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
            Write(sheet, row, cls.ClassName, cls.CourseName, $"{classTotal} ({cls.HopeStudents})", cls.Attendance, cls.Assignments);
            sheet.Row(row).Style.Font.SetBold();
            sheet.Row(row).Style.Fill.SetBackgroundColor(XLColor.FromHtml("#EFF8FE"));
            row++;
            foreach (var student in cls.Students)
            {
                Write(sheet, row, cls.ClassName, cls.CourseName, student.FullName, student.Attendance, student.Assignments);
                row++;
            }
        }

        sheet.SheetView.FreezeRows(headerRow);
        sheet.Columns(1, headers.Length).AdjustToContents(headerRow, Math.Min(row, headerRow + 200));
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return new HopeSchoolExportFile(stream.ToArray(), ContentType,
            $"hope_school_report_program_{report.ProgramId}_{clock.UtcNow:yyyyMMdd}.xlsx");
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
