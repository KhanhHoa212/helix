using Helix.Application.Features.Dashboard.Reports;
using Helix.Application.Features.HopeSchool.Queries.GetHopeMonitoring;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace Helix.API.Controllers;

[Authorize(Roles = Roles.HopeSchoolRepresentative)]
public class HopeMonitoringController(IMediator mediator) : BaseApiController
{
    [HttpGet("{view:regex(^(learning|students|options|evidence|insights)$)}")]
    public async Task<IActionResult> Get(string view, [FromQuery] GetHopeMonitoringQuery query, CancellationToken ct)
        => Ok(await mediator.Send(query with { View = view }, ct));
    [HttpGet("reports/limits")]
    public async Task<IActionResult> ReportLimits(CancellationToken ct)
        => Ok(await mediator.Send(new GetMonitoringReportLimitsQuery(true), ct));
    [HttpPost("reports")]
    public async Task<IActionResult> CreateReport([FromBody] CreateMonitoringReportCommand command, CancellationToken ct)
        => Ok(await mediator.Send(command.ForHope(), ct));
    [HttpGet("reports/{id:guid}")]
    public async Task<IActionResult> Report(Guid id, [FromQuery] ReadMonitoringReportQuery query, CancellationToken ct)
        => Ok(await mediator.Send((query with { Id = id }).ForHope(), ct));
}
