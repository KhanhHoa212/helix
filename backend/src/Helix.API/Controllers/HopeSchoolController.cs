using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolFilterOptions;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolSummary;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Route("api/hope-school")]
[Authorize]
public class HopeSchoolController(ISender sender) : BaseApiController
{
    [HttpGet("summary")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetSummary(CancellationToken cancellationToken)
        => Ok(await sender.Send(new GetHopeSchoolSummaryQuery(), cancellationToken));

    [HttpGet("students")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetStudents(
        [FromQuery] string? searchTerm,
        [FromQuery] string? placementStatus,
        [FromQuery] long? programId,
        [FromQuery] long? courseId,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
        => Ok(await sender.Send(
            new GetHopeSchoolStudentsTrackingQuery(searchTerm, placementStatus, programId, courseId, pageNumber, pageSize),
            cancellationToken));

    [HttpGet("programs")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetPrograms(
        [FromQuery] string? searchTerm,
        [FromQuery] string? status,
        [FromQuery] bool? hasEnrolledStudents,
        [FromQuery] string? sortBy,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
        => Ok(await sender.Send(
            new GetHopeSchoolProgramsQuery(searchTerm, status, hasEnrolledStudents, sortBy, pageNumber, pageSize),
            cancellationToken));

    [HttpGet("programs/filter-options")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetFilterOptions(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolFilterOptionsQuery(), cancellationToken));

    [HttpGet("programs/lookup")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetProgramsLookup(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolProgramsLookupQuery(), cancellationToken));
}
