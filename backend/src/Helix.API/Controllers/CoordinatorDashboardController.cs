using Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Coordinator)]
public class CoordinatorDashboardController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> GetOverview(CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new GetCoordinatorOverviewQuery(), cancellationToken));
}
