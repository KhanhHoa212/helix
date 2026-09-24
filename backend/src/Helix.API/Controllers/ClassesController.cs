using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Application.Features.Classes.Commands.CreateClass;
using Helix.Application.Features.Classes.Commands.DeleteClass;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.Commands.RemoveMentor;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Queries.GetAvailableMentors;
using Helix.Application.Features.Classes.Queries.GetClassDetail;
using Helix.Application.Features.Classes.Queries.GetClasses;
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
        CancellationToken cancellationToken = default)
    {
        var query = new GetClassesQuery(courseId, programId, mentorId, status, search, pageNumber, pageSize);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetClassById(long id, CancellationToken cancellationToken)
    {
        var query = new GetClassDetailQuery(id);
        var result = await _mediator.Send(query, cancellationToken);
        return Ok(result);
    }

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

    [HttpDelete("{id:long}")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]
    public async Task<IActionResult> DeleteClass(long id, CancellationToken cancellationToken)
    {
        var command = new DeleteClassCommand(id);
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
        var daysOfWeek = request.DaysOfWeek ?? request.Slots?.Select(s => s.DayOfWeek).Distinct().ToList() ?? new List<DayOfWeek>();
        var command = new GenerateSessionsCommand(
            id,
            request.StartDate,
            request.EndDate,
            daysOfWeek,
            request.StartTime,
            request.EndTime,
            request.MeetingLink,
            request.Notes,
            request.Slots
        );

        var result = await _mediator.Send(command, cancellationToken);
        return Ok(result);
    }
}

public record AssignMentorRequest(long MentorId);

public record GenerateSessionsRequest(
    DateOnly StartDate,
    DateOnly EndDate,
    List<DayOfWeek>? DaysOfWeek = null,
    TimeOnly? StartTime = null,
    TimeOnly? EndTime = null,
    string? MeetingLink = null,
    string? Notes = null,
    List<ClassScheduleSlotDto>? Slots = null
);
