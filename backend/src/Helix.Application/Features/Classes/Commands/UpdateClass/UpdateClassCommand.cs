using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.UpdateClass;

public record UpdateClassCommand(
    long Id,
    string Name,
    short Capacity,
    ClassStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? SchedulePattern,
    long? MentorId,
    List<ClassScheduleSlotDto>? ScheduleSlots = null
) : IRequest<ClassDto>;
