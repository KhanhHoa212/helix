using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Helix.Application.Features.Grades.Commands.GradeSubmission;
using Helix.Application.Features.Grades.Commands.ReturnGrade;
using Helix.Application.Features.Grades.Queries.GetClassResults;
using Helix.Application.Features.Grades.Queries.GetGradeHistory;
using Helix.Shared.Constants;
using MediatR;
using Helix.Application.Features.Grades.Comments;

namespace Helix.API.Controllers;

[Authorize]
public class GradesController : BaseApiController
{
    private readonly IMediator _mediator;

    public GradesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet("submissions/{submissionId:long}/comments")]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> Comments(long submissionId, [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(new GetSubmissionCommentsQuery(submissionId, pageNumber, pageSize), cancellationToken));

    [HttpPost("submissions/{submissionId:long}/comments")]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> Comment(long submissionId, [FromBody] SubmissionCommentRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new PostSubmissionCommentCommand(submissionId, request.Text), cancellationToken));

    /// <summary>Every current student of a class with their assignment results, attendance and follow-up flags.</summary>
    [HttpGet("classes/{classId:long}/results")]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> ClassResults(long classId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassResultsQuery(classId), cancellationToken));

    [HttpGet("submissions/{submissionId:long}/history")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> GetHistory(long submissionId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetGradeHistoryQuery(submissionId), cancellationToken));

    [HttpPost("submissions/{submissionId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Grade(
        long submissionId,
        [FromBody] GradeSubmissionRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GradeSubmissionCommand(
            submissionId,
            request.Score,
            request.Feedback,
            request.ChangeReason,
            request.ExpectedSubmissionUpdatedAt), cancellationToken));

    [HttpPost("submissions/{submissionId:long}/return")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Return(
        long submissionId,
        [FromBody] ReturnGradeRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ReturnGradeCommand(submissionId, request.ExpectedSubmissionUpdatedAt),
            cancellationToken));
}

public record GradeSubmissionRequest(
    decimal Score,
    string Feedback,
    string? ChangeReason,
    DateTimeOffset ExpectedSubmissionUpdatedAt);

public record ReturnGradeRequest(DateTimeOffset ExpectedSubmissionUpdatedAt);
public record SubmissionCommentRequest(string Text);
