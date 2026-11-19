using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Users.Commands.UnlinkGoogleAccount;

/// <summary>
/// Admin removes the Google identity bound to an account so the next Google sign-in with the
/// account's email binds afresh. Recovery path for BR-05 when a person legitimately changes
/// Google identity (recreated account, re-assigned Workspace address after review).
/// </summary>
public record UnlinkGoogleAccountCommand(long UserId) : IRequest<Unit>, IAuditableCommand
{
    public string AuditAction => "User.GoogleUnlinked";
    public string? AuditEntityType => "User";
    public string? AuditEntityId => UserId.ToString(System.Globalization.CultureInfo.InvariantCulture);
}
