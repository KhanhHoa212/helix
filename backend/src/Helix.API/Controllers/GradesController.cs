using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Helix.Application.Features.Grades.Commands.GradeSubmission;
using Helix.Application.Features.Grades.Commands.ReturnGrade;
using Helix.Application.Features.Grades.Queries.GetGradeHistory;
using Helix.Shared.Constants;
using MediatR;

namespace Helix.API.Controllers;

[Authorize]
public class GradesController : BaseApiController
{
    private readonly IMediator _mediator;

    public GradesController(IMediator mediator)
    {
        _mediator = mediator;
    }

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
