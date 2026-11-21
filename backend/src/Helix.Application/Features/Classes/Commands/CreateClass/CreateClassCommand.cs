using Helix.Application.Common.Security;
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
) : IRequest<ClassDto>, IAuditableCommand
{
    public string AuditAction => "Class.Created";
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Course #{CourseId}\nName: {Name}\nCapacity: {Capacity}\nMentor: {(MentorId.HasValue ? MentorId.Value.ToString() : "-")}";
}
