using Helix.Application.Common.Security;
using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public record GenerateSessionsCommand(
    long ClassId,
    DateOnly? StartDate = null,
    DateOnly? EndDate = null,
    List<DayOfWeek>? DaysOfWeek = null,
    TimeOnly? StartTime = null,
    TimeOnly? EndTime = null,
    string? MeetingLink = null,
    string? Notes = null,
    List<ClassScheduleSlotDto>? Slots = null,
    DateTimeOffset ExpectedClassUpdatedAt = default
) : IRequest<IReadOnlyList<SessionSummaryDto>>, IAuditableCommand
{
    public string AuditAction => "Class.SessionsGenerated";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
}
