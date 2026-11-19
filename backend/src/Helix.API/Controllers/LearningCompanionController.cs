using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Commands;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Maintenance of the shared learning memory. The skill state is derived from the evidence ledger, so these actions only
/// recompute it; they never add or change evidence.
/// </summary>
[Authorize(Policy = Policies.AdminOnly)]
public class LearningCompanionController : BaseApiController
{
    private readonly IMediator _mediator;

    public LearningCompanionController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// <summary>
    /// Recomputes the skill state from the ledger for one student (<paramref name="studentId"/>) or for one page of students.
    /// For a page, call again with the returned <c>nextAfterStudentId</c> until it is null.
    /// </summary>
    [HttpPost("rebuild")]
    public async Task<ActionResult<RebuildLearningStateResult>> Rebuild(
        [FromQuery] long? studentId,
        [FromQuery] long afterStudentId = 0,
        [FromQuery] int take = LearningStateRebuilder.MaxPageSize,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(new RebuildLearningStateCommand(studentId, afterStudentId, take), cancellationToken));
}
