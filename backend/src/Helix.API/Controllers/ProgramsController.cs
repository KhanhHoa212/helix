using Helix.Application.Features.Academic.Deletion;
using Helix.Application.Features.Programs.Commands.ArchiveProgram;
using Helix.Application.Features.Programs.Commands.CreateProgram;
using Helix.Application.Features.Programs.Commands.DeleteProgram;
using Helix.Application.Features.Programs.Commands.DuplicateProgram;
using Helix.Application.Features.Programs.Commands.RestoreProgram;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Application.Features.Programs.Queries.GetProgramById;
using Helix.Application.Features.Programs.Queries.GetPrograms;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class ProgramsController : BaseApiController
{
    private readonly IMediator _mediator;

    public ProgramsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetPrograms(
        [FromQuery] ProgramStatus? status,
        [FromQuery] string? search,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var query = new GetProgramsQuery(status, search, pageNumber, pageSize);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetProgramById(long id, CancellationToken cancellationToken)
    {
        var query = new GetProgramByIdQuery(id);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpPost]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> CreateProgram(
        [FromBody] CreateProgramCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(nameof(GetProgramById), new { id = result.Id }, result);
    }

    [HttpPost("{id:long}/duplicate")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> DuplicateProgram(
        long id,
        [FromBody] DuplicateProgramRequest request,
        CancellationToken cancellationToken)
    {
        var command = new DuplicateProgramCommand(
            id,
            request.NewName,
            request.CopyCourses,
            request.CopyClassTemplates,
            request.CopyWeeklySchedules,
            request.CopyAssignments,
            request.CopyMaterials);
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(
            nameof(GetProgramById),
            new { id = result.CreatedProgramId },
            result);
    }

    [HttpPut("{id:long}")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> UpdateProgram(
        long id,
        [FromBody] UpdateProgramCommand command,
        CancellationToken cancellationToken)
    {
        if (id != command.Id)
        {
            return BadRequest(new { message = "The route ID does not match the request ID." });
        }

        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("{id:long}/archive")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> ArchiveProgram(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new ArchiveProgramCommand(id), cancellationToken);
        return Ok(new { success = result, message = "Program archived." });
    }

    [HttpPost("{id:long}/restore")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> RestoreProgram(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new RestoreProgramCommand(id), cancellationToken);
        return Ok(new { success = result, message = "Program restored as Draft." });
    }

    // Permanent deletion of an unused record is an Admin-only exception to "business data is
    // not hard-deleted"; Coordinators archive instead. The handler still refuses used records.
    [HttpDelete("{id:long}")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> DeleteProgram(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new DeleteProgramCommand(id), cancellationToken);
        return Ok(new { success = result, message = "Unused program permanently deleted." });
    }

    /// <summary>What deleting the program together with its contents would remove, for the confirmation dialog.</summary>
    [HttpGet("{id:long}/deletion-impact")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> GetProgramDeletionImpact(long id, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetDeletionImpactQuery(AcademicDeletionKind.Program, id), cancellationToken));

    // Deletes the program with its courses, classes, enrollments, attendance, assignments and grades. Assessments,
    // question banks and library materials are unlinked, not deleted. The typed program name is checked server-side.
    [HttpPost("{id:long}/delete-with-contents")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> DeleteProgramWithContents(
        long id, [FromBody] DeleteWithContentsRequest request, CancellationToken cancellationToken)
    {
        var impact = await _mediator.Send(
            new DeleteWithContentsCommand(AcademicDeletionKind.Program, id, request.ConfirmName), cancellationToken);
        return Ok(new { success = true, message = "Program and its contents permanently deleted.", impact });
    }
}

/// <summary>Body of every "delete with contents" call (program, course, class): the name the person typed back.</summary>
public record DeleteWithContentsRequest(string ConfirmName);

public record DuplicateProgramRequest(
    string NewName,
    bool CopyCourses,
    bool CopyClassTemplates,
    bool CopyWeeklySchedules,
    bool CopyAssignments,
    bool CopyMaterials
);
