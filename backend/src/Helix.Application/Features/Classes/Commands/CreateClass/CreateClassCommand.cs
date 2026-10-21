using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.CreateClass;

public record CreateClassCommand(
    long CourseId,
    string Name,
    short Capacity = 30,
    DateOnly? StartDate = null,
    DateOnly? EndDate = null,
    string? SchedulePattern = null,
    long? MentorId = null,
    List<ClassScheduleSlotDto>? ScheduleSlots = null
) : IRequest<ClassDto>;
