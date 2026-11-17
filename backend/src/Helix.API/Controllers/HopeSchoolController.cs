using Helix.Application.Features.HopeSchool.Classes;
using Helix.Application.Features.HopeSchool.Overview;
using Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;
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

    // ── Dashboard widgets and student history ───────────────────────

    [HttpGet("today")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetToday(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeTodayQuery(), cancellationToken));

    [HttpGet("attention")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetAttention(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeAttentionQuery(), cancellationToken));

    [HttpGet("students/{id:long}/attendance")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetStudentAttendance(long id, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeStudentAttendanceQuery(id), cancellationToken));

    [HttpGet("students/{id:long}/gradebook")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetStudentGradebook(long id, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeStudentGradebookQuery(id), cancellationToken));

    // ── Classes (read-only class workspace) ─────────────────────────

    [HttpGet("classes")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetClasses(
        [FromQuery] string? searchTerm,
        [FromQuery] long? programId,
        [FromQuery] long? courseId,
        [FromQuery] string? status,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
        => Ok(await sender.Send(
            new GetHopeClassesQuery(searchTerm, programId, courseId, status, pageNumber, pageSize),
            cancellationToken));

    [HttpGet("classes/{classId:long}")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetClass(long classId, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeClassQuery(classId), cancellationToken));

    [HttpGet("classes/{classId:long}/sessions/{sessionId:long}")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetClassSession(long classId, long sessionId, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeClassSessionQuery(classId, sessionId), cancellationToken));

    [HttpGet("classes/{classId:long}/students/{studentId:long}")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetClassStudent(long classId, long studentId, CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeClassStudentQuery(classId, studentId), cancellationToken));

    [HttpGet("classes/{classId:long}/materials/{materialId:long}/access-url")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> GetClassMaterialUrl(
        long classId, long materialId, [FromQuery] bool download = false, CancellationToken cancellationToken = default)
        => Ok(new { url = await sender.Send(new GetHopeClassMaterialUrlQuery(classId, materialId, download), cancellationToken) });

    [HttpGet("classes/{classId:long}/export")]
    [Authorize(Roles = Roles.HopeSchoolRepresentative)]
    public async Task<IActionResult> ExportClass(long classId, [FromQuery] string? language, CancellationToken cancellationToken = default)
    {
        var file = await sender.Send(new ExportHopeClassQuery(classId, language), cancellationToken);
        return File(file.FileBytes, file.ContentType, file.FileName);
    }

    [HttpGet("programs/filter-options")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetFilterOptions(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolFilterOptionsQuery(), cancellationToken));

    [HttpGet("programs/lookup")]
    [Authorize(Roles = $"{Roles.HopeSchoolRepresentative},{Roles.Coordinator},{Roles.Admin}")]
    public async Task<IActionResult> GetProgramsLookup(CancellationToken cancellationToken = default)
        => Ok(await sender.Send(new GetHopeSchoolProgramsLookupQuery(), cancellationToken));
}
