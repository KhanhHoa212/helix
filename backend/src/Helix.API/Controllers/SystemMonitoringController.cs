using Helix.Application.Features.SystemMonitoring.Queries.GetSystemMonitoring;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Health of the database, the background queues and sign-in security for administrators. Read-only and never cached:
/// the page polls it, and an old answer would hide an outage.
/// </summary>
[Authorize(Policy = Policies.AdminOnly)]
[Route("api/system-monitoring")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class SystemMonitoringController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new GetSystemMonitoringQuery(), cancellationToken));
}
