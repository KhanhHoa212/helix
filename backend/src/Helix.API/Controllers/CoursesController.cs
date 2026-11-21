using Helix.Application.Features.Courses.Commands.ArchiveCourse;
using Helix.Application.Features.Courses.Commands.CreateCourse;
using Helix.Application.Features.Courses.Commands.DeleteCourse;
using Helix.Application.Features.Courses.Commands.DuplicateCourse;
using Helix.Application.Features.Courses.Commands.RestoreCourse;
using Helix.Application.Features.Courses.Commands.UpdateCourse;
using Helix.Application.Features.Courses.Queries.GetCourseById;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class CoursesController : BaseApiController
{
    private readonly IMediator _mediator;

    public CoursesController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpGet]
    public async Task<IActionResult> GetCourses(
        [FromQuery] long? programId,
        [FromQuery] CourseLevel? level,
        [FromQuery] CourseStatus? status,
        [FromQuery] string? search,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var query = new GetCoursesQuery(programId, level, status, search, pageNumber, pageSize);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetCourseById(long id, CancellationToken cancellationToken)
    {
        var query = new GetCourseByIdQuery(id);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpPost]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> CreateCourse(
        [FromBody] CreateCourseCommand command,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(nameof(GetCourseById), new { id = result.Id }, result);
    }

    [HttpPost("{id:long}/duplicate")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> DuplicateCourse(
        long id,
        [FromBody] DuplicateCourseRequest request,
        CancellationToken cancellationToken)
    {
        var command = new DuplicateCourseCommand(
            id,
            request.TargetProgramId,
            request.NewName,
            request.CopyClassTemplates,
            request.CopyWeeklySchedules,
            request.CopyAssignments,
            request.CopyMaterials);
        var result = await _mediator.Send(command, cancellationToken);
        return CreatedAtAction(nameof(GetCourseById), new { id = result.CreatedCourseId }, result);
    }

    [HttpPut("{id:long}")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> UpdateCourse(
        long id,
        [FromBody] UpdateCourseCommand command,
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
    public async Task<IActionResult> DeleteCourse(long id, CancellationToken cancellationToken)
    {
        var command = new DeleteCourseCommand(id);
        var result = await _mediator.Send(command, cancellationToken);
        return Ok(new { success = result, message = "Khóa học chưa sử dụng đã được xóa vĩnh viễn." });
    }

    [HttpPost("{id:long}/archive")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> ArchiveCourse(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new ArchiveCourseCommand(id), cancellationToken);
        return Ok(new { success = result, message = "Khóa học đã được lưu trữ (Archived)." });
    }

    [HttpPost("{id:long}/restore")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> RestoreCourse(long id, CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(new RestoreCourseCommand(id), cancellationToken);
        return Ok(new { success = result, message = "Khóa học đã được khôi phục." });
    }
}

public record DuplicateCourseRequest(
    long TargetProgramId,
    string NewName,
    bool CopyClassTemplates,
    bool CopyWeeklySchedules,
    bool CopyAssignments,
    bool CopyMaterials
);
