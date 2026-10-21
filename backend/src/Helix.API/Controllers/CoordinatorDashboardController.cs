using Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles = Roles.Coordinator)]
public class CoordinatorDashboardController(IMediator mediator) : BaseApiController
{
    [HttpGet]
    public async Task<IActionResult> GetOverview([FromQuery] GetCoordinatorOverviewQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));

    [HttpGet("operations")]
    public async Task<IActionResult> GetOperations([FromQuery] GetCoordinatorOperationsQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));

    [HttpGet("learning")]
    public async Task<IActionResult> GetLearning([FromQuery] GetCoordinatorLearningQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));

    [HttpGet("students")]
    public async Task<IActionResult> GetStudents([FromQuery] GetCoordinatorStudentEvidenceQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));
}
