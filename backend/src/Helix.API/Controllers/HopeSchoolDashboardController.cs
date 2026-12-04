using Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

/// <summary>
/// Learning and student monitoring of Hope School, read-only: the classes Hope School may open and only Hope School
/// students in them.
/// </summary>
[Authorize(Roles = Roles.HopeSchoolRepresentative)]
public class HopeSchoolDashboardController(IMediator mediator) : BaseApiController
{
    [HttpGet("learning")]
    public async Task<IActionResult> GetLearning([FromQuery] GetCoordinatorLearningQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));

    [HttpGet("students")]
    public async Task<IActionResult> GetStudents([FromQuery] GetCoordinatorStudentEvidenceQuery query, CancellationToken cancellationToken) =>
        Ok(await mediator.Send(query, cancellationToken));
}
