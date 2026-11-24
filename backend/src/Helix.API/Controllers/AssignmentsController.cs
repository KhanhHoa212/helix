using Helix.Application.Features.Assignments.Commands.AddAssignmentAttachment;
using Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;
using Helix.Application.Features.Assignments.Commands.CreateAssignment;
using Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;
using Helix.Application.Features.Assignments.Commands.DeleteAssignment;
using Helix.Application.Features.Assignments.Commands.ReopenAssignment;
using Helix.Application.Features.Assignments.Commands.UpdateAssignment;
using Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;
using Helix.Application.Features.Assignments.Queries.GetAssignmentOptions;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachments;
using Helix.Application.Features.Assignments.Queries.GetAssignments;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Helix.Application.Features.Assignments.Commands.ScheduleAssignment;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAnalytics;

namespace Helix.API.Controllers;

[Authorize]
public class AssignmentsController : BaseApiController
{
    private readonly IMediator _mediator;

    public AssignmentsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpPut("{assignmentId:long}/schedule")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Schedule(long assignmentId, [FromBody] AssignmentScheduleRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new ScheduleAssignmentCommand(assignmentId, request.PublishAt, request.ExpectedUpdatedAt), cancellationToken));

    [HttpGet("{assignmentId:long}/analytics")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Analytics(long assignmentId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAssignmentAnalyticsQuery(assignmentId), cancellationToken));

    [HttpPost]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Create(
        [FromBody] CreateAssignmentCommand command,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(command, cancellationToken));

    [HttpGet]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetAssignments(
        [FromQuery] GetAssignmentsQuery query,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(query, cancellationToken));

    [HttpGet("options")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> GetOptions(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAssignmentOptionsQuery(), cancellationToken));

    [HttpPut("{assignmentId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Update(
        long assignmentId,
        [FromBody] UpdateAssignmentRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateAssignmentCommand(
            assignmentId,
            request.Title,
            request.Instructions,
            request.SkillAreaId,
            request.Deadline,
            request.MaxScore,
            request.AllowLateSubmission,
            request.LatePenaltyPercent,
            request.AllowResubmission,
            request.MaxResubmissionCount,
            request.MaxSubmissionFiles,
            request.ExpectedUpdatedAt,
            request.SessionId,
            request.ClearSession,
            request.ShowScoreImmediately,
            request.ShowFeedbackImmediately), cancellationToken));

    [HttpDelete("{assignmentId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Delete(long assignmentId, [FromBody] DeleteAssignmentRequest request, CancellationToken cancellationToken)
    {
        await _mediator.Send(new DeleteAssignmentCommand(
            assignmentId, request.ExpectedUpdatedAt, request.AcknowledgedSubmittedStudents), cancellationToken);
        return NoContent();
    }

    [HttpPost("{assignmentId:long}/attachments")]
    [Consumes("multipart/form-data")]
    [Authorize(Roles = Roles.Mentor)]
    [RequestSizeLimit(12_582_912)]
    public async Task<IActionResult> AddAttachment(
        long assignmentId,
        [FromForm] AddAssignmentAttachmentRequest request,
        CancellationToken cancellationToken)
    {
        await using var stream = request.File.OpenReadStream();
        var result = await _mediator.Send(new AddAssignmentAttachmentCommand(
            assignmentId, request.File.FileName, request.File.ContentType, request.File.Length, stream), cancellationToken);
        return Ok(result);
    }

    [HttpGet("{assignmentId:long}/attachments")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetAttachments(long assignmentId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAssignmentAttachmentsQuery(assignmentId), cancellationToken));

    [HttpGet("{assignmentId:long}/attachments/{attachmentId:long}/access-url")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetAttachmentAccess(
        long assignmentId,
        long attachmentId,
        CancellationToken cancellationToken,
        [FromQuery] bool download = false) =>
        Ok(await _mediator.Send(new GetAssignmentAttachmentAccessQuery(assignmentId, attachmentId, download), cancellationToken));

    [HttpDelete("{assignmentId:long}/attachments/{attachmentId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> DeleteAttachment(
        long assignmentId,
        long attachmentId,
        CancellationToken cancellationToken)
    {
        await _mediator.Send(
            new DeleteAssignmentAttachmentCommand(assignmentId, attachmentId),
            cancellationToken);
        return NoContent();
    }

    [HttpPost("{assignmentId:long}/publish")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Publish(
        long assignmentId,
        [FromBody] AssignmentStatusRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ChangeAssignmentStatusCommand(assignmentId, AssignmentStatus.Published, request.ExpectedUpdatedAt),
            cancellationToken));

    [HttpPost("{assignmentId:long}/unpublish")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Unpublish(
        long assignmentId,
        [FromBody] AssignmentStatusRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ChangeAssignmentStatusCommand(assignmentId, AssignmentStatus.Draft, request.ExpectedUpdatedAt),
            cancellationToken));

    [HttpPost("{assignmentId:long}/close")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Close(
        long assignmentId,
        [FromBody] AssignmentStatusRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ChangeAssignmentStatusCommand(assignmentId, AssignmentStatus.Closed, request.ExpectedUpdatedAt),
            cancellationToken));

    [HttpPost("{assignmentId:long}/reopen")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Reopen(
        long assignmentId,
        [FromBody] ReopenAssignmentRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new ReopenAssignmentCommand(
            assignmentId, request.NewDeadline, request.ExpectedUpdatedAt), cancellationToken));

    [HttpPatch("{assignmentId:long}/deadline")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> UpdateDeadline(
        long assignmentId,
        [FromBody] UpdateAssignmentDeadlineRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateAssignmentDeadlineCommand(
            assignmentId, request.NewDeadline, request.ExpectedUpdatedAt), cancellationToken));
}

public record AssignmentStatusRequest(DateTimeOffset ExpectedUpdatedAt);
/// <summary>
/// <paramref name="AcknowledgedSubmittedStudents"/> is the number of students the mentor saw in the
/// confirmation; required once anyone has submitted, because their work and grades are deleted too.
/// </summary>
public record DeleteAssignmentRequest(DateTimeOffset ExpectedUpdatedAt, int? AcknowledgedSubmittedStudents = null);
public record ReopenAssignmentRequest(DateTimeOffset NewDeadline, DateTimeOffset ExpectedUpdatedAt);

public record UpdateAssignmentRequest(
    string Title,
    string? Instructions,
    int SkillAreaId,
    DateTimeOffset Deadline,
    decimal MaxScore,
    bool AllowLateSubmission,
    decimal LatePenaltyPercent,
    bool AllowResubmission,
    short MaxResubmissionCount,
    short MaxSubmissionFiles,
    DateTimeOffset ExpectedUpdatedAt,
    long? SessionId = null,
    bool ClearSession = false,
    bool ShowScoreImmediately = true,
    bool ShowFeedbackImmediately = true);

public record UpdateAssignmentDeadlineRequest(DateTimeOffset NewDeadline, DateTimeOffset ExpectedUpdatedAt);

public class AddAssignmentAttachmentRequest
{
    public IFormFile File { get; set; } = null!;
}

public record AssignmentScheduleRequest([property: System.Text.Json.Serialization.JsonRequired] DateTimeOffset? PublishAt, DateTimeOffset ExpectedUpdatedAt);
