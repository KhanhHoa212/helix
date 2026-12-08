using Helix.Application.Features.Academic.Deletion;
using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Application.Features.Classes.Commands.ArchiveClass;
using Helix.Application.Features.Classes.Commands.CreateClass;
using Helix.Application.Features.Classes.Commands.DeleteClass;
using Helix.Application.Features.Classes.Commands.DuplicateClass;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.Commands.RemoveMentor;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.Queries.GetAvailableMentors;
using Helix.Application.Features.Classes.Queries.GetClassDetail;
using Helix.Application.Features.Classes.Queries.GetClassLookup;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Application.Features.Classes.Queries.GetClassSchedulePreview;
using Helix.Application.Features.Classes.Queries.GetClassStudentProficiency;
using Helix.Application.Features.Materials.Queries.GetClassSessionMaterials;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class ClassesController : BaseApiController
{
    private readonly IMediator _mediator;

    public ClassesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetClasses(
        [FromQuery] long? courseId,
        [FromQuery] long? programId,
        [FromQuery] long? mentorId,
        [FromQuery] ClassStatus? status,
        [FromQuery] string? search,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] ClassSetupIssueFilter? setupIssue = null,
        CancellationToken cancellationToken = default)
    {
        var query = new GetClassesQuery(courseId, programId, mentorId, status, search, pageNumber, pageSize, setupIssue);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Program → Course → Class options for admin admission flows.
    /// Only open/upcoming classes are returned, evaluated in Vietnam-local time.
    /// </summary>
    [HttpGet("lookup")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> GetClassLookup(CancellationToken cancellationToken)
        => Ok(await _mediator.Send(new GetClassLookupQuery(), cancellationToken));

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetClassById(long id, CancellationToken cancellationToken)
    {
        var query = new GetClassDetailQuery(id);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:long}/session-materials")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator},{Roles.Mentor},{Roles.Student}")]
    public async Task<IActionResult> GetClassSessionMaterials(long id, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassSessionMaterialsQuery(id), cancellationToken));

    [HttpGet("{id:long}/students/{studentId:long}/proficiency")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator},{Roles.Mentor}")]
    public async Task<IActionResult> GetStudentProficiency(
        long id,
        long studentId,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassStudentProficiencyQuery(id, studentId), cancellationToken));

    [HttpGet("available-mentors")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> GetAvailableMentors(
        [FromQuery] long? classId,
        CancellationToken cancellationToken)
    {
        var query = new GetAvailableMentorsQuery(classId);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpPost]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> CreateClass(
        [FromBody] CreateClassCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(nameof(GetClassById), new { id = result.Id }, result);
    }

    [HttpPost("{id:long}/duplicate")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> DuplicateClass(
        long id,
        [FromBody] DuplicateClassRequest request,
        CancellationToken cancellationToken)
    {
        var command = new DuplicateClassCommand(
            id,
            request.TargetCourseId,
            request.NewName,
            request.CopyWeeklySchedule,
            request.CopyAssignments,
            request.CopyMaterials);
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(nameof(GetClassById), new { id = result.CreatedClassId }, result);
    }

    [HttpPut("{id:long}")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> UpdateClass(
        long id,
        [FromBody] UpdateClassCommand command,
        CancellationToken cancellationToken)
    {
        if (id != command.Id)
        {
            return BadRequest(new { message = "Id trong URL không khớp với Id trong dữ liệu gửi lên." });
        }

        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }

    // Permanent deletion of an unused record is an Admin-only exception to "business data is
    // not hard-deleted"; Coordinators archive instead. The handler still refuses used records.
    [HttpDelete("{id:long}")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> DeleteClass(long id, CancellationToken cancellationToken)
    {
        var command = new DeleteClassCommand(id);
        var result = await _mediator.Send(command, cancellationToken);
        return Ok(new { success = result, message = "Lớp học chưa sử dụng đã được xóa vĩnh viễn." });
    }

    /// <summary>What deleting the class together with its contents would remove, for the confirmation dialog.</summary>
    [HttpGet("{id:long}/deletion-impact")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> GetClassDeletionImpact(long id, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetDeletionImpactQuery(AcademicDeletionKind.Class, id), cancellationToken));

    // Deletes the class with its sessions, enrollments, attendance, assignments and grades. Assessments, question banks
    // and library materials are unlinked, not deleted. The typed class name is checked server-side.
    [HttpPost("{id:long}/delete-with-contents")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> DeleteClassWithContents(
        long id, [FromBody] DeleteWithContentsRequest request, CancellationToken cancellationToken)
    {
        var impact = await _mediator.Send(
            new DeleteWithContentsCommand(AcademicDeletionKind.Class, id, request.ConfirmName), cancellationToken);
        return Ok(new { success = true, message = "Class and its contents permanently deleted.", impact });
    }

    [HttpPost("{id:long}/archive")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> ArchiveClass(long id, CancellationToken cancellationToken)
    {
        var command = new ArchiveClassCommand(id);
        var result = await _mediator.Send(command, cancellationToken);
        return Ok(new { success = result, message = "Lớp học đã được lưu trữ (Archived)." });
    }

    [HttpPost("{id:long}/assign-mentor")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> AssignMentor(
        long id,
        [FromBody] AssignMentorRequest request,
        CancellationToken cancellationToken)
    {
        var command = new AssignMentorToClassCommand(id, request.MentorId);
        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("{id:long}/remove-mentor")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> RemoveMentor(long id, CancellationToken cancellationToken)
    {
        var command = new RemoveMentorFromClassCommand(id);
        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("{id:long}/generate-sessions")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> GenerateSessions(
        long id,
        [FromBody] GenerateSessionsRequest request,
        CancellationToken cancellationToken)
    {
        var command = new GenerateSessionsCommand(
            id,
            request.StartDate,
            request.EndDate,
            request.DaysOfWeek,
            request.StartTime,
            request.EndTime,
            request.MeetingLink,
            request.Notes,
            request.Slots,
            request.ExpectedClassUpdatedAt
        );

        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:long}/schedule-preview")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> GetSchedulePreview(long id, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetClassSchedulePreviewQuery(id), cancellationToken));

    [HttpPost("{id:long}/schedule-preview")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> PreviewSchedule(long id, [FromBody] ClassSchedulePreviewRequest request,
        CancellationToken cancellationToken) => Ok(await _mediator.Send(
            new GetClassSchedulePreviewQuery(id, request.Schedule, request.MeetingLink, request.Notes), cancellationToken));

    [HttpPost("{id:long}/rebuild-sessions")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> RebuildSessions(
        long id,
        [FromBody] RebuildSessionsRequest request,
        CancellationToken cancellationToken)
    {
        var command = new RebuildSessionsCommand(
            id,
            request.ExpectedClassUpdatedAt,
            request.MeetingLink,
            request.Notes,
            request.ExpectedSessionsVersion,
            request.Schedule);
        return Ok(await _mediator.Send(command, cancellationToken));
    }
}

public record AssignMentorRequest(long MentorId);

public record DuplicateClassRequest(
    long TargetCourseId,
    string NewName,
    bool CopyWeeklySchedule,
    bool CopyAssignments,
    bool CopyMaterials
);

public record GenerateSessionsRequest(
    DateOnly? StartDate = null,
    DateOnly? EndDate = null,
    List<DayOfWeek>? DaysOfWeek = null,
    TimeOnly? StartTime = null,
    TimeOnly? EndTime = null,
    string? MeetingLink = null,
    string? Notes = null,
    List<ClassScheduleSlotDto>? Slots = null,
    DateTimeOffset ExpectedClassUpdatedAt = default
);

public record RebuildSessionsRequest(
    DateTimeOffset ExpectedClassUpdatedAt,
    string? MeetingLink = null,
    string? Notes = null,
    string? ExpectedSessionsVersion = null,
    Helix.Application.Features.Classes.DTOs.ClassScheduleConfigurationDto? Schedule = null
);

public record ClassSchedulePreviewRequest(
    Helix.Application.Features.Classes.DTOs.ClassScheduleConfigurationDto? Schedule = null,
    string? MeetingLink = null, string? Notes = null);
