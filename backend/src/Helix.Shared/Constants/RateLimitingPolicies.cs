namespace Helix.Shared.Constants;

/// <summary>
/// Rate limiting policy names registered in API middleware.
/// Used with <c>[EnableRateLimiting(RateLimitingPolicies.Auth)]</c> on sensitive endpoints.
/// </summary>
public static class RateLimitingPolicies
{
    /// <summary>Authenticated per-student budget for pond mutations.</summary>
    public const string PondWrite = "PondWriteRateLimit";
    /// <summary>
    /// Strict sliding-window rate limit partitioned by client IP for authentication endpoints
    /// (login, forgot-password, reset-password, activation).
    /// Drops brute-force floods at the HTTP pipeline level before reaching database or BCrypt.
    /// </summary>
    public const string Auth = "AuthRateLimit";

    /// <summary>
    /// Lenient sliding-window rate limit partitioned by the hashed refresh-token cookie
    /// (IP fallback) for silent session endpoints (refresh, logout). Sessions behind a shared
    /// NAT IP (e.g. one school) keep independent quotas while replay floods from a single
    /// stolen cookie stay bounded before reaching the database.
    /// </summary>
    public const string AuthSession = "AuthSessionRateLimit";

    /// <summary>
    /// Rate limit for outbound AI generative calls (question explanation generation, regenerate, essay grading).
    /// Partitioned by authenticated Mentor User ID (with IP fallback) to prevent flooding provider quotas.
    /// </summary>
    public const string AiGeneration = "AiGenerationRateLimit";

    /// <summary>
    /// Rate limit for student submission creation endpoints to prevent spamming submissions
    /// and overloading background AI essay evaluation queues.
    /// Partitioned by authenticated Student User ID (with IP fallback).
    /// </summary>
    public const string SubmissionSubmit = "SubmissionSubmitRateLimit";
}
