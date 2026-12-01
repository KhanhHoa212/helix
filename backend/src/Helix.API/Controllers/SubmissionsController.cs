using Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback;
using Helix.Application.Features.AiFeedback.Commands.ReEvaluateSubmissionAiFeedback;
using Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;
using Helix.Application.Features.Submissions.Commands.CreateSubmission;
using Helix.Application.Features.Submissions.Commands.WithdrawSubmission;
using Helix.Application.Features.Submissions.Queries.GetSubmissionById;
using Helix.Application.Features.Submissions.Queries.GetSubmissionExerciseReview;
using Helix.Application.Features.Submissions.Queries.GetSubmissionFileAccessUrl;
using Helix.Application.Features.Submissions.Queries.GetSubmissions;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

[Authorize]
public class SubmissionsController : BaseApiController
{
    private const long RequestSizeLimitBytes = 55 * 1024 * 1024;
    private readonly IMediator _mediator;

    public SubmissionsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpPost]
    [Authorize(Roles = Roles.Student)]
    [EnableRateLimiting(RateLimitingPolicies.SubmissionSubmit)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(RequestSizeLimitBytes)]
    public async Task<IActionResult> Submit(
        [FromForm] CreateSubmissionRequest request,
        [FromHeader(Name = "Idempotency-Key")] Guid idempotencyKey,
        CancellationToken cancellationToken)
    {
        var uploads = request.Files.Select(file => new SubmissionUpload(
            file.OpenReadStream(), file.FileName, file.ContentType, file.Length)).ToList();

        try
        {
            var command = new CreateSubmissionCommand(request.AssignmentId, request.TextResponse, uploads, idempotencyKey);
            return Ok(await _mediator.Send(command, cancellationToken));
        }
        finally
        {
            foreach (var upload in uploads)
            {
                await upload.Stream.DisposeAsync();
            }
        }
    }

    [HttpDelete("{submissionId:long}")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Withdraw(
        long submissionId,
        [FromBody] WithdrawSubmissionRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new WithdrawSubmissionCommand(submissionId, request.ExpectedUpdatedAt), cancellationToken));

    [HttpGet("missing")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> GetMissing(
        [FromQuery] Helix.Application.Features.Submissions.Queries.GetMissingSubmissions.GetMissingSubmissionsQuery query,
        CancellationToken cancellationToken) => Ok(await _mediator.Send(query, cancellationToken));

    [HttpGet("{submissionId:long}")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetById(long submissionId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetSubmissionByIdQuery(submissionId), cancellationToken));

    [HttpGet]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetSubmissions(
        [FromQuery] GetSubmissionsQuery query,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(query, cancellationToken));

    [HttpGet("{submissionId:long}/files/{fileId:long}/access-url")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor)]
    public async Task<IActionResult> GetFileAccessUrl(
        long submissionId,
        long fileId,
        CancellationToken cancellationToken,
        [FromQuery] bool download = false) =>
        Ok(new
        {
            url = await _mediator.Send(
                new GetSubmissionFileAccessUrlQuery(submissionId, fileId, download), cancellationToken),
            expiresInMinutes = 15
        });

    [HttpGet("{submissionId:long}/exercise-review")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor + "," + Roles.Admin)]
    public async Task<IActionResult> GetExerciseReview(long submissionId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetSubmissionExerciseReviewQuery(submissionId), cancellationToken));

    /// <summary>
    /// Assigned mentor asks the AI to evaluate the essay answers again in another language
    /// (only while the feedback has not been released to the student).
    /// </summary>
    [HttpPost("{submissionId:long}/ai-feedback/re-evaluate")]
    [Authorize(Roles = Roles.Mentor)]
    [EnableRateLimiting(RateLimitingPolicies.AiGeneration)]
    public async Task<IActionResult> ReEvaluateAiFeedback(
        long submissionId,
        [FromBody] ReEvaluateSubmissionAiFeedbackRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ReEvaluateSubmissionAiFeedbackCommand(submissionId, request.Language), cancellationToken));

    [HttpGet("{submissionId:long}/ai-feedback")]
    [Authorize(Roles = Roles.Student + "," + Roles.Mentor + "," + Roles.Admin)]
    public async Task<IActionResult> GetAiFeedback(long submissionId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetSubmissionAiFeedbackQuery(submissionId), cancellationToken));

    /// <summary>
    /// Assigned mentor approves (optionally edits) the AI essay feedback and releases it to the student.
    /// </summary>
    [HttpPost("{submissionId:long}/ai-feedback/approve")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> ApproveAiFeedback(
        long submissionId,
        [FromBody] ApproveSubmissionAiFeedbackRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(
            new ApproveSubmissionAiFeedbackCommand(
                submissionId,
                request.OverallFeedback,
                request.Questions ?? [],
                request.ExpectedUpdatedAt,
                request.NotifyStudent),
            cancellationToken));
}

public record WithdrawSubmissionRequest(DateTimeOffset ExpectedUpdatedAt);

public record ReEvaluateSubmissionAiFeedbackRequest(string? Language = null);

public record ApproveSubmissionAiFeedbackRequest(
    string? OverallFeedback,
    IReadOnlyList<ReleasedEssayQuestionFeedback>? Questions,
    DateTimeOffset ExpectedUpdatedAt,
    bool NotifyStudent = true);

public sealed class CreateSubmissionRequest
{
    public long AssignmentId { get; set; }
    public string? TextResponse { get; set; }
    public List<IFormFile> Files { get; set; } = [];
}
