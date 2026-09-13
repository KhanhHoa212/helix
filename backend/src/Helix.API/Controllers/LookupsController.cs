using Helix.Application.Features.Lookups.Queries.GetDeviceOptions;
using Helix.Application.Features.Lookups.Queries.GetLearningLevels;
using Helix.Application.Features.Lookups.Queries.GetScheduleOptions;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class LookupsController : BaseApiController
{
    private readonly IMediator _mediator;

    public LookupsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// Canonical CEFR-aligned learning levels for self-assessment.
    /// Single source of truth — frontend must not hard-code level options.
    [HttpGet("learning-levels")]
    public async Task<IActionResult> GetLearningLevels(CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetLearningLevelsQuery(), cancellationToken);
        return Ok(result);
    }

    [HttpGet("device-options")]
    public async Task<IActionResult> GetDeviceOptions(CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetDeviceOptionsQuery(), cancellationToken);
        return Ok(result);
    }

    /// Coordinator-managed schedule_options table + distinct classes.schedule_pattern.
    [HttpGet("schedule-options")]
    public async Task<IActionResult> GetScheduleOptions(CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new GetScheduleOptionsQuery(), cancellationToken);
        return Ok(result);
    }
}
