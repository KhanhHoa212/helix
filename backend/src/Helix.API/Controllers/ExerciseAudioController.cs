using Helix.Application.Features.Exercises.Commands.UploadExerciseAudio;
using Helix.Application.Features.Exercises.Queries.GetExerciseAudio;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
[Route("api/assignments/{assignmentId:long}/exercise/audio")]
public class ExerciseAudioController(IMediator mediator) : BaseApiController
{
    [HttpPost]
    [Authorize(Roles = Roles.Mentor)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 12 * 1024 * 1024)]
    public async Task<IActionResult> Upload(long assignmentId, [FromForm] ExerciseAudioUploadRequest request, CancellationToken token)
    {
        await using var stream = request.File.OpenReadStream();
        return Ok(await mediator.Send(new UploadExerciseAudioCommand(assignmentId, request.File.FileName, request.File.Length, stream), token));
    }

    [HttpGet("access-url")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> Access(long assignmentId, [FromQuery] string? questionId, [FromQuery] string? storageKey, CancellationToken token) =>
        Ok(await mediator.Send(new GetExerciseAudioQuery(assignmentId, questionId, storageKey), token));
}
public class ExerciseAudioUploadRequest
{
    [System.ComponentModel.DataAnnotations.Required]
    public IFormFile File { get; set; } = null!;
}
