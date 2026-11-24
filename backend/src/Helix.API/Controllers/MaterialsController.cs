using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Helix.Application.Features.Materials.Commands.CreateMaterial;
using Helix.Application.Features.Materials.Commands.DeleteMaterial;
using Helix.Application.Features.Materials.Queries.GetMaterialAccessUrl;
using Helix.Application.Features.Materials.Queries.GetMaterials;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Helix.Application.Features.Materials.Commands.ManageMaterial;

namespace Helix.API.Controllers;

[Authorize]
public class MaterialsController : BaseApiController
{
    private const long RequestSizeLimitBytes = 12 * 1024 * 1024;
    private readonly IMediator _mediator;

    public MaterialsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpPost]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Coordinator)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(RequestSizeLimitBytes)]
    public async Task<IActionResult> Create(
        [FromForm] CreateMaterialRequest request,
        CancellationToken cancellationToken)
    {
        await using var stream = request.File?.OpenReadStream();
        var command = new CreateMaterialCommand(
            request.ClassId,
            request.Title,
            request.Description,
            request.FileType,
            request.SkillAreaId,
            request.Level,
            stream,
            request.File?.FileName,
            request.File?.ContentType,
            request.File?.Length,
            request.ExternalUrl, request.Shared, request.FolderId);
        return Ok(await _mediator.Send(command, cancellationToken));
    }

    [HttpPut("{materialId:long}")]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Coordinator)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(RequestSizeLimitBytes)]
    public async Task<IActionResult> Update(long materialId, [FromForm] UpdateMaterialRequest request, CancellationToken cancellationToken)
    {
        await using var stream = request.File?.OpenReadStream();
        await _mediator.Send(new UpdateMaterialCommand(materialId, request.Title, request.Description, request.SkillAreaId, request.Level,
            request.ExpectedUpdatedAt, request.ReplaceSource, request.FileType, stream, request.File?.FileName,
            request.File?.ContentType, request.File?.Length, request.ExternalUrl), cancellationToken);
        return NoContent();
    }

    [HttpPatch("{materialId:long}/archive")]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Coordinator)]
    public async Task<IActionResult> Archive(long materialId, [FromBody] ArchiveMaterialRequest request, CancellationToken cancellationToken)
    {
        await _mediator.Send(new ArchiveMaterialCommand(materialId, request.Archived, request.ExpectedUpdatedAt), cancellationToken);
        return NoContent();
    }

    [HttpGet]
    [Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> GetMaterials(
        [FromQuery] GetMaterialsQuery query,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(query, cancellationToken));

    [HttpGet("{materialId:long}/access-url")]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Student + "," + Roles.Coordinator + "," + Roles.Admin)]
    public async Task<IActionResult> GetAccessUrl(long materialId, CancellationToken cancellationToken, [FromQuery] bool download = false) =>
        Ok(new
        {
            url = await _mediator.Send(new GetMaterialAccessUrlQuery(materialId, download), cancellationToken),
            expiresInMinutes = 15
        });

    [HttpDelete("{materialId:long}")]
    [Authorize(Roles = Roles.Mentor + "," + Roles.Coordinator)]
    public async Task<IActionResult> Delete(long materialId, CancellationToken cancellationToken)
    {
        await _mediator.Send(new DeleteMaterialCommand(materialId), cancellationToken);
        return NoContent();
    }
}

public sealed class CreateMaterialRequest
{
    public long? ClassId { get; set; }
    public bool Shared { get; set; }
    public long? FolderId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public FileType FileType { get; set; }
    public int SkillAreaId { get; set; }
    public MaterialLevel Level { get; set; }
    public IFormFile? File { get; set; }
    public string? ExternalUrl { get; set; }
}

public sealed class UpdateMaterialRequest
{
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public int SkillAreaId { get; set; }
    public MaterialLevel Level { get; set; }
    public DateTimeOffset ExpectedUpdatedAt { get; set; }
    public bool ReplaceSource { get; set; }
    public FileType FileType { get; set; }
    public IFormFile? File { get; set; }
    public string? ExternalUrl { get; set; }
}
public record ArchiveMaterialRequest([property: System.Text.Json.Serialization.JsonRequired] bool Archived, DateTimeOffset ExpectedUpdatedAt);
