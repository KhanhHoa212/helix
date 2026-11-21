using Helix.Application.Common.Security;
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
) : IRequest<ClassDto>, IAuditableCommand
{
    public string AuditAction => "Class.Updated";
    public string AuditEntityType => "Class";
    public string AuditEntityId => Id.ToString();
    public string AuditDetails => $"Name: {Name}\nCapacity: {Capacity}\nStatus: {Status}\nMentor: {(MentorId.HasValue ? MentorId.Value.ToString() : "-")}";
}
