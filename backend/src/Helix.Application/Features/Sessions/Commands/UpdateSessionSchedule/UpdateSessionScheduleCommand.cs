using Helix.Application.Common.Security;
using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;

public record UpdateSessionScheduleCommand(
    long SessionId,
    long MentorId,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? MeetingLink,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<SessionDto>, IAuditableCommand
{
    public string AuditAction => "Session.Rescheduled";
    public string AuditEntityType => "Session";
    public string AuditEntityId => SessionId.ToString();
    public string AuditDetails => $"Date: {SessionDate:yyyy-MM-dd}, Time: {StartTime:HH:mm}-{EndTime:HH:mm}, Mentor #{MentorId}";
}
