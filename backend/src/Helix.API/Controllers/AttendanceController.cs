using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Helix.Application.Features.Attendance.Commands.RecordAttendance;
using Helix.Application.Features.Attendance.Queries.GetSessionAttendance;
using Helix.Shared.Constants;
using MediatR;
using Helix.Application.Features.Attendance.Commands.SetCourseAttendancePolicy;
using Helix.Application.Features.Attendance.Queries.GetCourseAttendancePolicy;
using Helix.Application.Features.Attendance.Queries.GetClassAttendanceSummary;
using System.Text.Json.Serialization;
using Helix.Application.Features.Attendance.Queries.GetAttendanceHistory;
using Helix.Application.Features.Attendance.Exports;

namespace Helix.API.Controllers;

[Authorize]
public class AttendanceController : BaseApiController
{
    private readonly IMediator _mediator;

    public AttendanceController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet("classes/{classId:long}/history")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> History(long classId, [FromQuery] DateOnly? fromDate, [FromQuery] DateOnly? toDate,
        [FromQuery] long? studentId, [FromQuery] string? search, [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(new GetAttendanceHistoryQuery(classId, fromDate, toDate, studentId, search, pageNumber, pageSize), cancellationToken));

    [HttpPost("classes/{classId:long}/exports")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> Export(long classId, [FromBody] AttendanceExportRequest request, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new RequestAttendanceExportCommand(classId, request.FromDate, request.ToDate,
            request.RequestKey, request.StudentId, request.Search, request.Language), cancellationToken);
        return Accepted($"/api/attendance/exports/{result.Id}", result);
    }

    [HttpGet("exports/{exportId:long}")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> ExportStatus(long exportId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAttendanceExportQuery(exportId), cancellationToken));

    [HttpGet("exports/{exportId:long}/download")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> ExportDownload(long exportId, CancellationToken cancellationToken) =>
        Ok(new { url = await _mediator.Send(new DownloadAttendanceExportQuery(exportId), cancellationToken) });

    [HttpGet("courses/{courseId:long}/policy")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> GetCoursePolicy(long courseId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetCourseAttendancePolicyQuery(courseId), cancellationToken));

    [HttpPut("courses/{courseId:long}/policy")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator)]
    public async Task<IActionResult> SetCoursePolicy(long courseId, [FromBody] SetCourseAttendancePolicyRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new SetCourseAttendancePolicyCommand(courseId, request.MaxAbsences,
            request.ExpectedUpdatedAt), cancellationToken));

    [HttpGet("classes/{classId:long}/summary")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> GetClassSummary(long classId, [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20, CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(new GetClassAttendanceSummaryQuery(classId, pageNumber, pageSize), cancellationToken));

    [HttpGet("sessions/{sessionId:long}")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetSessionAttendance(
        long sessionId,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(
            new GetSessionAttendanceQuery(sessionId, pageNumber, pageSize), cancellationToken));

    [HttpPut("sessions/{sessionId:long}/sheet")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Mentor)]
    public async Task<IActionResult> SubmitSheet(long sessionId, [FromBody] AttendanceSheetRequest request, CancellationToken token) =>
        Ok(new { saved = await _mediator.Send(new Helix.Application.Features.Attendance.Commands.SubmitAttendance.SubmitAttendanceCommand(sessionId, request.Marks), token) });

    [HttpPut("sessions/{sessionId:long}/students/{studentId:long}")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Mentor)]
    public async Task<IActionResult> Record(
        long sessionId,
        long studentId,
        [FromBody] RecordAttendanceRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new RecordAttendanceCommand(
                sessionId, studentId, request.Status, request.Note, request.ExpectedUpdatedAt),
            cancellationToken));
}

public record RecordAttendanceRequest(
    [property: JsonRequired] Helix.Domain.Enums.AttendanceStatus Status,
    string? Note,
    DateTimeOffset? ExpectedUpdatedAt);

public sealed record SetCourseAttendancePolicyRequest(
    [property: JsonRequired] int? MaxAbsences,
    DateTimeOffset? ExpectedUpdatedAt);

public record AttendanceExportRequest(DateOnly FromDate, DateOnly ToDate, string RequestKey, long? StudentId = null, string? Search = null, string Language = "en");

public record AttendanceSheetRequest(IReadOnlyList<Helix.Application.Features.Attendance.Commands.SubmitAttendance.AttendanceMark> Marks);
