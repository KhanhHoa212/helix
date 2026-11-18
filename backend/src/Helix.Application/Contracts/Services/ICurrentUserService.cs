using Helix.Application.Common.Security;

namespace Helix.Application.Contracts.Services;

public interface ICurrentUserService
{
    string? UserId { get; }

    string? Email { get; }

    bool IsAuthenticated { get; }

    /// <summary>
    /// Server-observed client IP (BR-06). Null outside HTTP context (tests, background jobs).
    /// </summary>
    string? IpAddress { get; }

    /// <summary>
    /// Server-observed User-Agent header. Null outside HTTP context.
    /// </summary>
    string? UserAgent { get; }

    /// <summary>
    /// The account row the JWT validator read for the current request, or null when there is
    /// none (no HTTP request, a WebSocket connection, an unauthenticated call).
    /// </summary>
    AuthenticatedActor? ValidatedActor => null;
}
