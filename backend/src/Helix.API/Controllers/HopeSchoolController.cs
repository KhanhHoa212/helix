using Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolFilterOptions;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentDetail;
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

    [HttpGet("students/export")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> ExportStudents(
        [FromQuery] string? searchTerm,
        [FromQuery] string? placementStatus,
        [FromQuery] long? programId,
        [FromQuery] long? courseId,
        [FromQuery] string? language,
        CancellationToken cancellationToken = default)
    {
        var file = await sender.Send(
            new ExportHopeSchoolStudentsQuery(searchTerm, placementStatus, programId, courseId, language),
            cancellationToken);
        return File(file.FileBytes, file.ContentType, file.FileName);
    }

    [HttpGet("students/{id:long}")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetStudent(long id, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolStudentDetailQuery(id), cancellationToken));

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

    // ── Shared reports ──────────────────────────────────────────────

    [HttpGet("reports/programs")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetSharedReports(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetSharedProgramReportsQuery(), cancellationToken));

    [HttpGet("reports/programs/{id:long}")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetProgramReport(long id, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetProgramReportQuery(id), cancellationToken));

    [HttpGet("reports/programs/{id:long}/export")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> ExportProgramReport(long id, [FromQuery] string? language, CancellationToken cancellationToken = default)
    {
        var file = await sender.Send(new ExportProgramReportQuery(id, language), cancellationToken);
        return File(file.FileBytes, file.ContentType, file.FileName);
    }

    [HttpGet("programs/{id:long}/report-sharing")]
    [Authorize(Roles = $"{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetReportSharing(long id, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetProgramReportSharingQuery(id), cancellationToken));

    [HttpPut("programs/{id:long}/report-sharing")]
    [Authorize(Roles = $"{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> SetReportSharing(long id, [FromBody] SetReportSharingRequest request, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new SetProgramReportSharingCommand(id, request.Shared), cancellationToken));

    [HttpGet("programs/filter-options")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetFilterOptions(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolFilterOptionsQuery(), cancellationToken));

    [HttpGet("programs/lookup")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetProgramsLookup(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolProgramsLookupQuery(), cancellationToken));
}

/// <summary>Body of PUT /api/hope-school/programs/{id}/report-sharing.</summary>
public record SetReportSharingRequest(bool Shared);
