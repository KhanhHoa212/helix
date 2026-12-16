using Helix.Application.Features.Maintenance;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

public class MaintenanceController(IMediator mediator) : BaseApiController
{
    [HttpGet("schedule")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> GetSchedule(CancellationToken token) =>
        Ok(await mediator.Send(new GetMaintenanceScheduleQuery(), token));

    [HttpPut("schedule")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> SaveSchedule(SaveMaintenanceScheduleCommand command, CancellationToken token) =>
        Ok(await mediator.Send(command, token));

    [HttpPost("schedule/cancel")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> CancelSchedule(CancelMaintenanceScheduleCommand command, CancellationToken token) =>
        Ok(await mediator.Send(command, token));

    [HttpGet("upcoming")]
    [AllowAnonymous]
    public async Task<IActionResult> GetUpcoming(CancellationToken token) =>
        Ok(await mediator.Send(new GetUpcomingMaintenanceQuery(), token));
}
