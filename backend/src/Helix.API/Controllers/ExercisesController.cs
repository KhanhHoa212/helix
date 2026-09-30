using Helix.Application.Features.Exercises.Commands.ImportExercise;
using Helix.Application.Features.Exercises.Commands.SaveExercise;
using Helix.Application.Features.Exercises.Commands.RetryExercise;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Exercises.Queries.GetExerciseReview;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Mentor)]
[Route("api/assignments/{assignmentId:long}/exercise")]
public class ExercisesController(IMediator mediator) : BaseApiController
{
    [HttpGet("review")]
    public async Task<IActionResult> Review(long assignmentId, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new GetExerciseReviewQuery(assignmentId), cancellationToken));

    [HttpPost("import")]
    [RequestSizeLimit(54 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 54 * 1024 * 1024)]
    public async Task<IActionResult> Import(long assignmentId, [FromForm] IFormFile file,
        [FromForm] DateTimeOffset? expectedUpdatedAt, CancellationToken cancellationToken)
    {
        await using var stream = file.OpenReadStream();
        await mediator.Send(new ImportExerciseCommand(assignmentId, file.FileName, file.Length, stream, expectedUpdatedAt), cancellationToken);
        return Accepted();
    }

    [HttpPut("draft")]
    [RequestSizeLimit(8 * 1024 * 1024)]
    public async Task<IActionResult> Save(long assignmentId, [FromBody] SaveExerciseRequest request, CancellationToken cancellationToken)
    {
        await mediator.Send(new SaveExerciseCommand(assignmentId, request.ExpectedUpdatedAt, request.Draft, request.Approve), cancellationToken);
        return NoContent();
    }

    [HttpPost("retry")]
    public async Task<IActionResult> Retry(long assignmentId, [FromBody] AssignmentStatusRequest request, CancellationToken cancellationToken)
    {
        await mediator.Send(new RetryExerciseCommand(assignmentId, request.ExpectedUpdatedAt), cancellationToken);
        return Accepted();
    }
}
public record SaveExerciseRequest(DateTimeOffset ExpectedUpdatedAt, ExerciseDraftDto Draft, bool Approve);
