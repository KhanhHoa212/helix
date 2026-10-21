using Helix.Application.Features.Materials.Commands.SaveMaterialFolder;
using Helix.Application.Features.Materials.Commands.DeleteMaterialFolder;
using Helix.Application.Features.Materials.Commands.DetachClassMaterial;
using Helix.Application.Features.Materials.Commands.AttachLibraryMaterials;
using Helix.Application.Features.Materials.Queries.GetMaterialLibrary;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
public class MaterialLibraryController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> Browse([FromQuery] GetMaterialLibraryQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));

    [HttpPost("folders")]
    public async Task<IActionResult> SaveFolder([FromBody] SaveMaterialFolderCommand command, CancellationToken cancellationToken) =>
        Ok(new { id = await mediator.Send(command, cancellationToken) });

    [HttpDelete("folders/{folderId:long}")]
    public async Task<IActionResult> DeleteFolder(long folderId, [FromQuery] bool shared, CancellationToken cancellationToken)
    {
        await mediator.Send(new DeleteMaterialFolderCommand(folderId, shared), cancellationToken);
        return NoContent();
    }

    [HttpDelete("classes/{classId:long}/materials/{materialId:long}")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> DetachClassMaterial(long classId, long materialId, CancellationToken cancellationToken)
    {
        await mediator.Send(new DetachClassMaterialCommand(classId, materialId), cancellationToken);
        return NoContent();
    }

    [HttpPost("attach")]
    [Authorize(Roles = Roles.Mentor)]
    public async Task<IActionResult> Attach([FromBody] AttachLibraryMaterialsCommand command, CancellationToken cancellationToken) =>
        Ok(new { added = await mediator.Send(command, cancellationToken) });
}
