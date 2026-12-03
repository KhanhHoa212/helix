using Helix.Application.Features.RoleMonitoring.Queries.GetRoleMonitoring;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// The status of the functions a coordinator, mentor, student or Hope School account uses, scoped to that account's
/// own data. Read-only and never cached: the page polls it.
/// </summary>
[Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student + "," + Roles.HopeSchoolRepresentative)]
[Route("api/role-monitoring")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class RoleMonitoringController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken) =>
        Ok(await mediator.Send(new GetRoleMonitoringQuery(), cancellationToken));
}
