using Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;
using Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;
using Helix.Application.Features.AiFeedback.Queries.GetExerciseFeedbackStatus;
using Helix.Application.Features.AiFeedback.Queries.GetFeedbackVersionHistory;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Mentor)]
[Route("api/assignments/{assignmentId:long}/exercise/feedback")]
public class ExerciseFeedbackController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> GetStatus(long assignmentId, CancellationToken cancellationToken)
    {
        var result = await mediator.Send(new GetExerciseFeedbackStatusQuery(assignmentId), cancellationToken);
        return Ok(result);
    }

    [HttpPost("generate")]
    [EnableRateLimiting(RateLimitingPolicies.AiGeneration)]
    public async Task<IActionResult> Generate(
        long assignmentId,
        [FromBody] GenerateFeedbackRequest? request,
        CancellationToken cancellationToken)
    {
        var command = new GenerateExerciseFeedbackCommand(assignmentId, request?.QuestionIds);
        var result = await mediator.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{questionId}/history")]
    public async Task<IActionResult> GetHistory(
        long assignmentId,
        string questionId,
        [FromQuery] int? pageNumber = null,
        [FromQuery] int? pageSize = null,
        CancellationToken cancellationToken = default)
    {
        var result = await mediator.Send(
            new GetFeedbackVersionHistoryQuery(assignmentId, questionId, pageNumber, pageSize),
            cancellationToken);
        return Ok(result);
    }

    public Task<IActionResult> GetHistory(
        long assignmentId,
        string questionId,
        CancellationToken cancellationToken)
        => GetHistory(assignmentId, questionId, null, null, cancellationToken);

    [HttpPut("{questionId}")]
    public async Task<IActionResult> Update(
        long assignmentId,
        string questionId,
        [FromBody] UpdateFeedbackRequest request,
        CancellationToken cancellationToken)
    {
        var result = await mediator.Send(
            new UpdateQuestionFeedbackCommand(assignmentId, questionId, request.ContentJson),
            cancellationToken);
        return Ok(result);
    }

    [HttpPost("{questionId}/approve")]
    public async Task<IActionResult> Approve(
        long assignmentId,
        string questionId,
        CancellationToken cancellationToken)
    {
        var result = await mediator.Send(
            new ApproveQuestionFeedbackCommand(assignmentId, questionId),
            cancellationToken);
        return Ok(result);
    }

    [HttpPost("{questionId}/reject")]
    public async Task<IActionResult> Reject(
        long assignmentId,
        string questionId,
        [FromBody] RejectFeedbackRequest request,
        CancellationToken cancellationToken)
    {
        var result = await mediator.Send(
            new RejectQuestionFeedbackCommand(assignmentId, questionId, request.Reason),
            cancellationToken);
        return Ok(result);
    }

    [HttpPost("{questionId}/regenerate")]
    [EnableRateLimiting(RateLimitingPolicies.AiGeneration)]
    public async Task<IActionResult> Regenerate(
        long assignmentId,
        string questionId,
        [FromBody] RegenerateFeedbackRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await mediator.Send(
            new RegenerateQuestionFeedbackCommand(assignmentId, questionId, request?.Force ?? false),
            cancellationToken);
        return Ok(result);
    }
}

public record GenerateFeedbackRequest(IReadOnlyList<string>? QuestionIds = null);

public record UpdateFeedbackRequest(string ContentJson);

public record RejectFeedbackRequest(string Reason);

public record RegenerateFeedbackRequest(bool Force = false);
