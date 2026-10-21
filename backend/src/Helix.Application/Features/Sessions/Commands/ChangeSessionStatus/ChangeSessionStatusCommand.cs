using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Helix.Application.Common.Security;

namespace Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;

public record ChangeSessionStatusCommand(
    long SessionId,
    SessionStatus Status,
    DateTimeOffset ExpectedUpdatedAt, string? Reason = null) : IRequest<SessionDto>, IAuditableCommand
{
    public string AuditAction => Status == SessionStatus.Cancelled ? "Session.Cancelled" : "Session.Completed";
    public string AuditEntityType => "Session";
    public string AuditEntityId => SessionId.ToString();
    public string? AuditDetails => Reason?.Trim();
}
