using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Helix.Application.Features.Attendance.Commands.RecordAttendance;
using Helix.Application.Features.Attendance.Queries.GetSessionAttendance;
using Helix.Shared.Constants;
using MediatR;

namespace Helix.API.Controllers;

[Authorize]
public class AttendanceController : BaseApiController
{
    private readonly IMediator _mediator;

    public AttendanceController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet("sessions/{sessionId:long}")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetSessionAttendance(
        long sessionId,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(
            new GetSessionAttendanceQuery(sessionId, pageNumber, pageSize), cancellationToken));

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
    Helix.Domain.Enums.AttendanceStatus Status,
    string? Note,
    DateTimeOffset? ExpectedUpdatedAt);
