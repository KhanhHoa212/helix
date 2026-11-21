using Helix.Application.Common.Security;
using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Commands.CreateSession;

public record CreateSessionCommand(
    long ClassId,
    long MentorId,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? MeetingLink,
    string? Notes) : IRequest<SessionDto>, IAuditableCommand
{
    public string AuditAction => "Session.Created";
    public string AuditEntityType => "Session";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Class #{ClassId}, Date: {SessionDate:yyyy-MM-dd}, Time: {StartTime:HH:mm}-{EndTime:HH:mm}, Mentor #{MentorId}";
}
