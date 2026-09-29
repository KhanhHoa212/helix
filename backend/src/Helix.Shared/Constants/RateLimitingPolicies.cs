namespace Helix.Shared.Constants;

/// <summary>
/// Rate limiting policy names registered in API middleware.
/// Used with <c>[EnableRateLimiting(RateLimitingPolicies.Auth)]</c> on sensitive endpoints.
/// </summary>
public static class RateLimitingPolicies
{
    /// <summary>
    /// Strict sliding-window rate limit partitioned by client IP for authentication endpoints
    /// (login, forgot-password, reset-password, activation).
    /// Drops brute-force floods at the HTTP pipeline level before reaching database or BCrypt.
    /// </summary>
    public const string Auth = "AuthRateLimit";
}
