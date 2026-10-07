using Helix.Application.Features.Files.Commands.UploadFile;
using Helix.Application.Features.Files.Queries.GetFileAccessUrl;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Shared file endpoints.
/// Feature modules (Materials, Submissions, …) should prefer calling the
/// underlying MediatR requests from their OWN authorized handlers so
/// per-resource permission checks stay with the feature (BR-06).
/// </summary>
[Authorize]
public class FilesController : BaseApiController
{
    // Slightly above the 10 MB policy to allow multipart framing overhead.
    private const long RequestSizeLimitBytes = 22 * 1024 * 1024; // 20 MB file + multipart overhead

    private readonly IMediator _mediator;

    public FilesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// <summary>
    /// Uploads a file. Returns the storage key — persist it as file metadata (BR-40).
    /// </summary>
    [HttpPost("upload")]
    [RequestSizeLimit(RequestSizeLimitBytes)]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> Upload(IFormFile file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new
            {
                success = false,
                message = "File is required.",
                errors = (IDictionary<string, string[]>?)null
            });
        }

        await using var stream = file.OpenReadStream();
        var command = new UploadFileCommand(stream, file.FileName, file.ContentType, file.Length);
        var result = await _mediator.Send(command, cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Mints a short-lived read URL for a private object (default 15 minutes).
    /// </summary>
    [HttpGet("access-url")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> GetAccessUrl(
        [FromQuery] string storageKey,
        [FromQuery] int? expiryMinutes,
        CancellationToken cancellationToken)
    {
        var url = await _mediator.Send(
            new GetFileAccessUrlQuery(storageKey, expiryMinutes),
            cancellationToken);

        return Ok(new { storageKey, url, expiryMinutes = expiryMinutes ?? 15 });
    }
}
