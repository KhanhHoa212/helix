using Helix.Application.Features.Sessions.Timetable;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student + "," + Roles.Admin)]
public class TimetableController(IMediator mediator) : BaseApiController
{
    [HttpGet("configuration")]
    public async Task<IActionResult> Get(CancellationToken token) =>
        Ok(await mediator.Send(new GetTimetableConfigurationQuery(), token));

    [HttpPut("configuration")]
    [Authorize(Roles = Roles.Coordinator)]
    public async Task<IActionResult> Save(SaveTimetableConfigurationCommand command, CancellationToken token) =>
        Ok(await mediator.Send(command, token));
}
