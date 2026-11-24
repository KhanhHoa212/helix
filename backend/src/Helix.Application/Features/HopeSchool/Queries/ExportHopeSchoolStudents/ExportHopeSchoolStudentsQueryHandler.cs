using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Application.Features.Sessions;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;

public class ExportHopeSchoolStudentsQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock) : IRequestHandler<ExportHopeSchoolStudentsQuery, HopeSchoolExportFile>
{
    /// <summary>
    /// Bounded export: far above a school's intake, small enough for one request. A larger match is
    /// refused (409 HOPE_EXPORT_TOO_LARGE) instead of silently writing only the first rows.
    /// </summary>
    public const int MaxRows = 5000;

    private const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public async Task<HopeSchoolExportFile> Handle(ExportHopeSchoolStudentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can export Hope School students.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        // Same filters, ordering and scope as the on-screen list, just one large page.
        var tracking = new GetHopeSchoolStudentsTrackingQuery(
            request.SearchTerm, request.PlacementStatus, request.ProgramId, request.CourseId,
            PageNumber: 1, PageSize: MaxRows);
        var matching = await GetHopeSchoolStudentsTrackingQueryHandler
            .BuildCountQuery(context, tracking)
            .CountAsync(cancellationToken);
        if (matching > MaxRows)
        {
            throw new ConflictException(
                $"The export is limited to {MaxRows} students but {matching} match the current filters. Narrow the filters and try again.",
                "HOPE_EXPORT_TOO_LARGE");
        }

        var students = await GetHopeSchoolStudentsTrackingQueryHandler
            .BuildPagedTrackingQuery(context, tracking)
            .ToListAsync(cancellationToken);

        var vi = string.Equals(request.Language, "vi", StringComparison.OrdinalIgnoreCase);
        string[] headers = vi
            ? ["Họ và tên", "Email", "Số điện thoại", "Trạng thái tài khoản", "Lớp (khóa học · chương trình)", "Danh sách gần nhất", "Ngày gửi"]
            : ["Full name", "Email", "Phone", "Account status", "Classes (course · program)", "Latest list", "Submitted on"];
        var unassigned = vi ? "Chưa xếp lớp" : "Not placed yet";

        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add(vi ? "Hoc vien" : "Students");
        for (var col = 0; col < headers.Length; col++)
        {
            var cell = sheet.Cell(1, col + 1);
            cell.Value = headers[col];
            cell.Style.Font.SetBold();
            cell.Style.Fill.SetBackgroundColor(XLColor.FromHtml("#0C4A7A"));
            cell.Style.Font.SetFontColor(XLColor.White);
        }

        for (var i = 0; i < students.Count; i++)
        {
            var s = students[i];
            var row = i + 2;
            sheet.Cell(row, 1).SetValue(s.FullName);
            sheet.Cell(row, 2).SetValue(s.Email);
            sheet.Cell(row, 3).Style.NumberFormat.Format = "@"; // keep leading zeros
            sheet.Cell(row, 3).SetValue(s.Phone ?? string.Empty);
            sheet.Cell(row, 4).SetValue(s.AccountStatus);
            sheet.Cell(row, 5).SetValue(s.Placements.Count == 0
                ? unassigned
                : string.Join("\n", s.Placements.Select(p => $"{p.ClassName} ({p.CourseName} · {p.ProgramName})")));
            sheet.Cell(row, 5).Style.Alignment.WrapText = true;
            if (s.ImportBatchId is { } batchId && s.ImportedAt is { } importedAt)
            {
                sheet.Cell(row, 6).SetValue($"#{batchId}");
                // The date shown on screen is Vietnam-local, so the export writes that same date.
                sheet.Cell(row, 7).SetValue(SessionJoinWindow.LocalNow(importedAt.UtcDateTime).Date);
                sheet.Cell(row, 7).Style.DateFormat.Format = "yyyy-mm-dd";
            }
            else
            {
                // Students without an import row (admin-created or bulk-imported) have no list.
                sheet.Cell(row, 6).SetValue("—");
                sheet.Cell(row, 7).SetValue("—");
            }
        }

        sheet.SheetView.FreezeRows(1);
        sheet.Columns(1, headers.Length).AdjustToContents(1, Math.Min(students.Count + 1, 200));

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        var stamp = clock.UtcNow.ToString("yyyyMMdd");
        return new HopeSchoolExportFile(stream.ToArray(), ContentType, $"hope_school_students_{stamp}.xlsx");
    }
}
