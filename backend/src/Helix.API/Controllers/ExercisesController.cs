using Helix.Application.Features.Exercises.Commands.ImportExercise;
using Helix.Application.Features.Exercises.Commands.SaveExercise;
using Helix.Application.Features.Exercises.Commands.ExtractExercise;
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
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(22 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 22 * 1024 * 1024)]
    public async Task<IActionResult> Import(long assignmentId, [FromForm] ImportExerciseFileRequest request, CancellationToken cancellationToken)
    {
        await using var stream = request.File.OpenReadStream();
        return Ok(await mediator.Send(new ImportExerciseCommand(assignmentId, request.File.FileName, request.File.Length, stream, request.ExpectedUpdatedAt), cancellationToken));
    }

    [HttpPut("draft")]
    [RequestSizeLimit(8 * 1024 * 1024)]
    public async Task<IActionResult> Save(long assignmentId, [FromBody] SaveExerciseRequest request, CancellationToken cancellationToken)
    {
        await mediator.Send(new SaveExerciseCommand(assignmentId, request.ExpectedUpdatedAt, request.Draft, request.Approve), cancellationToken);
        return NoContent();
    }

    // One AI batch per request, sent in order by the client; a request stays below the browser and proxy time limits.
    [HttpPost("extract/{batch:int}")]
    public async Task<IActionResult> Extract(long assignmentId, int batch, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new ExtractExerciseBatchCommand(assignmentId, batch), cancellationToken));

    [HttpPost("extract/finish")]
    public async Task<IActionResult> FinishExtraction(long assignmentId, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new FinishExerciseExtractionCommand(assignmentId), cancellationToken));
}
public record SaveExerciseRequest(DateTimeOffset ExpectedUpdatedAt, ExerciseDraftDto Draft, bool Approve);

public class ImportExerciseFileRequest
{
    public IFormFile File { get; set; } = null!;
    public DateTimeOffset? ExpectedUpdatedAt { get; set; }
}
