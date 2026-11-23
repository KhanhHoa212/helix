using Helix.Application.Features.Sessions.Commands.CreateSession;
using Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;
using Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;
using Helix.Application.Features.Sessions.Commands.UpdateSessionTeachingDetails;
using Helix.Application.Features.Sessions.Queries.GetSessionById;
using Helix.Application.Features.Sessions.Queries.GetSessionOptions;
using Helix.Application.Features.Sessions.Queries.GetSessions;
using Helix.Application.Features.Materials.Commands.AttachSessionMaterial;
using Helix.Application.Features.Materials.Commands.DetachSessionMaterial;
using Helix.Application.Features.Materials.Queries.GetSessionMaterials;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class SessionsController : BaseApiController
{
    private readonly IMediator _mediator;

    public SessionsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpPost]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator)]
    public async Task<IActionResult> CreateSession(
        [FromBody] CreateSessionCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(nameof(GetSessionById), new { sessionId = result.Id }, result);
    }

    [HttpGet("{sessionId:long}")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetSessionById(
        long sessionId,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetSessionByIdQuery(sessionId), cancellationToken);
        return Ok(result);
    }

    [HttpGet]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetSessions(
        [FromQuery] GetSessionsQuery query,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpGet("options")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator)]
    public async Task<IActionResult> GetOptions(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetSessionOptionsQuery(), cancellationToken));

    [HttpPut("{sessionId:long}/schedule")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator)]
    public async Task<IActionResult> UpdateSchedule(
        long sessionId,
        [FromBody] UpdateSessionScheduleRequest request,
        CancellationToken cancellationToken)
    {
        var command = new UpdateSessionScheduleCommand(
            sessionId, request.MentorId, request.SessionDate, request.StartTime, request.EndTime,
            request.MeetingLink, request.ExpectedUpdatedAt);
        return Ok(await _mediator.Send(command, cancellationToken));
    }

    [HttpPut("{sessionId:long}/teaching-details")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> UpdateTeachingDetails(
        long sessionId,
        [FromBody] UpdateSessionTeachingDetailsRequest request,
        CancellationToken cancellationToken)
    {
        var command = new UpdateSessionTeachingDetailsCommand(
            sessionId, request.MeetingLink, request.RecordingLink, request.Notes, request.ExpectedUpdatedAt, request.Title);
        return Ok(await _mediator.Send(command, cancellationToken));
    }

    [HttpPost("{sessionId:long}/cancel")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator)]
    public async Task<IActionResult> Cancel(
        long sessionId,
        [FromBody] ChangeSessionStatusRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ChangeSessionStatusCommand(sessionId, SessionStatus.Cancelled, request.ExpectedUpdatedAt, request.Reason),
            cancellationToken));

    [HttpPost("{sessionId:long}/complete")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Complete(
        long sessionId,
        [FromBody] ChangeSessionStatusRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ChangeSessionStatusCommand(sessionId, SessionStatus.Done, request.ExpectedUpdatedAt),
            cancellationToken));

    [HttpPost("{sessionId:long}/materials/{materialId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> AttachMaterial(
        long sessionId,
        long materialId,
        [FromBody] AttachSessionMaterialRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new AttachSessionMaterialCommand(sessionId, materialId, request.DisplayOrder), cancellationToken));

    [HttpDelete("{sessionId:long}/materials/{materialId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> DetachMaterial(
        long sessionId,
        long materialId,
        CancellationToken cancellationToken)
    {
        await _mediator.Send(new DetachSessionMaterialCommand(sessionId, materialId), cancellationToken);
        return NoContent();
    }

    [HttpPatch("{sessionId:long}/materials/{materialId:long}/placement")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> SetMaterialPlacement(long sessionId, long materialId, [FromBody] SessionMaterialPlacementRequest request, CancellationToken cancellationToken)
    {
        await _mediator.Send(new Helix.Application.Features.Materials.Commands.ManageMaterial.SetSessionMaterialPlacementCommand(
            sessionId, materialId, request.IsPostSession, request.ExpectedIsPostSession), cancellationToken);
        return NoContent();
    }

    [HttpGet("{sessionId:long}/materials")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetMaterials(long sessionId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetSessionMaterialsQuery(sessionId), cancellationToken));
}

public record UpdateSessionScheduleRequest(
    long MentorId,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? MeetingLink,
    DateTimeOffset ExpectedUpdatedAt);

public record UpdateSessionTeachingDetailsRequest(
    string? MeetingLink,
    string? RecordingLink,
    string? Notes,
    DateTimeOffset ExpectedUpdatedAt,
    string? Title = null);

public record ChangeSessionStatusRequest(DateTimeOffset ExpectedUpdatedAt, string? Reason = null);
public record AttachSessionMaterialRequest(short DisplayOrder = 0);
public record SessionMaterialPlacementRequest([property: System.Text.Json.Serialization.JsonRequired] bool IsPostSession,
    [property: System.Text.Json.Serialization.JsonRequired] bool ExpectedIsPostSession);
