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

namespace Helix.API.Controllers;

[Authorize]
public class AttendanceController : BaseApiController
{
    private readonly IMediator _mediator;

    public AttendanceController(IMediator mediator)
    {
        _mediator = mediator;
    }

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

    [HttpPost("sessions/{sessionId:long}/students/{studentId:long}/void")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> Void(long sessionId, long studentId, [FromBody] VoidAttendanceRequest request, CancellationToken ct) =>
        Ok(await _mediator.Send(new Helix.Application.Features.Attendance.Commands.VoidAttendance.VoidAttendanceCommand(
            sessionId, studentId, request.Reason, request.ExpectedUpdatedAt), ct));

    [HttpPut("sessions/{sessionId:long}/students/{studentId:long}")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Mentor)]
    public async Task<IActionResult> Record(
        long sessionId,
        long studentId,
        [FromBody] RecordAttendanceRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new RecordAttendanceCommand(
                sessionId, studentId, request.Status, request.Note, request.ExpectedUpdatedAt, request.CorrectionReason),
            cancellationToken));
}

public record RecordAttendanceRequest(
    [property: JsonRequired] Helix.Domain.Enums.AttendanceStatus Status,
    string? Note,
    DateTimeOffset? ExpectedUpdatedAt, string? CorrectionReason = null);

public sealed record SetCourseAttendancePolicyRequest(
    [property: JsonRequired] int? MaxAbsences,
    DateTimeOffset? ExpectedUpdatedAt);

public sealed record VoidAttendanceRequest([property: JsonRequired] string Reason, [property: JsonRequired] DateTimeOffset ExpectedUpdatedAt);
