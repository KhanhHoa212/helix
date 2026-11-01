using Helix.Application.Features.Dashboard.Queries.GetMonitoringGradingQueue;
using Helix.Application.Features.Dashboard.Reports;
using Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence;
using Helix.Application.Features.Dashboard.Queries.GetMonitoringOptions;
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

    [HttpGet("options")]
    public async Task<IActionResult> Options([FromQuery] GetMonitoringOptionsQuery query, CancellationToken ct) => Ok(await mediator.Send(query, ct));

    [HttpGet("grading-queue")]
    public async Task<IActionResult> GradingQueue([FromQuery] GetMonitoringGradingQueueQuery query, CancellationToken ct) => Ok(await mediator.Send(query, ct));
    [HttpGet("insights")]
    public async Task<IActionResult> Insights([FromQuery] Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQuery query, CancellationToken ct) => Ok(await mediator.Send(query, ct));
    [HttpGet("evidence")]
    public async Task<IActionResult> Evidence([FromQuery] GetMonitoringEvidenceQuery query, CancellationToken ct) => Ok(await mediator.Send(query, ct));
    [HttpGet("reports/limits")]
    public async Task<IActionResult> ReportLimits(CancellationToken ct)
        => Ok(await mediator.Send(new GetMonitoringReportLimitsQuery(false), ct));
    [HttpPost("reports")]
    public async Task<IActionResult> CreateReport([FromBody] CreateMonitoringReportCommand command, CancellationToken ct)
        => Ok(await mediator.Send(command, ct));
    [HttpGet("reports/{id:guid}")]
    public async Task<IActionResult> Report(Guid id, [FromQuery] ReadMonitoringReportQuery query, CancellationToken ct)
        => Ok(await mediator.Send(query with { Id = id }, ct));
}
