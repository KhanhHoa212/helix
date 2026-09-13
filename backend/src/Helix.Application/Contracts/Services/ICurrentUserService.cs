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
}
