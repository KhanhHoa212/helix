using Helix.Application.Common.Security;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Auth.Common;

/// <summary>
/// Builds the audit rows for sign-in and account-security events. These handlers are
/// deliberately not <c>IAuditableCommand</c> (that would also log every successful
/// sign-in), so the rows are written explicitly. Only safe metadata is stored: never
/// the password, a token or the request body.
/// </summary>
internal static class AuthAuditLog
{
    public const string LoginFailed = "Auth.LoginFailed";
    public const string LoginSucceeded = "Auth.LoginSucceeded";
    public const string RefreshTokenReuseDetected = "Auth.RefreshTokenReuse";
    public const string AccountLocked = "Auth.AccountLocked";
    public const string PasswordReset = "Auth.PasswordReset";
    public const string AccountActivated = "Account.Activated";

    /// <summary>An event on an existing account, performed by nobody authenticated.</summary>
    public static AuditLog ForAnonymous(string action, long userId, string details, ICurrentUserService currentUser) =>
        Create(action, userId, actorUserId: null, details, currentUser);

    /// <summary>An event the account owner performed on their own account via an emailed link.</summary>
    public static AuditLog ForSelf(string action, long userId, string details, ICurrentUserService currentUser) =>
        Create(action, userId, actorUserId: userId, details, currentUser);

    private static AuditLog Create(
        string action, long userId, long? actorUserId, string details, ICurrentUserService currentUser) =>
        new()
        {
            ActorUserId = actorUserId,
            // Clipped to the column limits (as AuditBehavior does): a client-controlled
            // User-Agent must never make the save fail, least of all the activation save.
            Action = AuditText.Truncate(action, 100),
            EntityType = "User",
            EntityId = AuditText.Truncate(userId.ToString(), 50),
            Details = AuditText.Truncate(details, 1000),
            IpAddress = AuditText.Truncate(currentUser.IpAddress, 45),
            UserAgent = AuditText.Truncate(currentUser.UserAgent, 500),
        };
}
