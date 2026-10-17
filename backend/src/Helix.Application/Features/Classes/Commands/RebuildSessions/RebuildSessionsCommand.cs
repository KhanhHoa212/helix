using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.RebuildSessions;

public record RebuildSessionsCommand(
    long ClassId,
    DateTimeOffset ExpectedClassUpdatedAt,
    string? MeetingLink,
    string? Notes,
    string? ExpectedSessionsVersion = null,
    ClassScheduleConfigurationDto? Schedule = null
) : IRequest<RebuildSessionsResult>, IAuditableCommand
{
    public string AuditAction => "Class.TimetableRebuilt";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
}
