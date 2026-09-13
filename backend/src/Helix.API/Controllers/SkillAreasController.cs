using Helix.Application.Features.SkillAreas.Queries.GetSkillAreas;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class SkillAreasController : BaseApiController
{
    private readonly IMediator _mediator;

    public SkillAreasController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// Canonical skill list backing Learning Profile target-skills (DB: skill_areas).
    [HttpGet]
    public async Task<IActionResult> GetSkillAreas(CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetSkillAreasQuery(), cancellationToken);
        return Ok(result);
    }
}
