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
    /// Sign-in (password and Google), partitioned by client IP. Sized for a whole class signing
    /// in at once behind one school NAT address; guessing one account is stopped separately by
    /// the per-account lockout (BR-01). Drops floods before they reach the database or BCrypt.
    /// </summary>
    public const string Auth = "AuthRateLimit";

    /// <summary>
    /// Account recovery (forgot password, reset password, activation/setup), partitioned by
    /// client IP. Stricter than sign-in: these are rare per person and forgot-password sends
    /// email, so a low quota limits mail abuse without blocking a class signing in.
    /// </summary>
    public const string AuthRecovery = "AuthRecoveryRateLimit";

    /// <summary>
    /// Lenient sliding-window rate limit partitioned by client IP for silent session endpoints
    /// (refresh, logout). Never keyed on the refresh cookie: it is unauthenticated when the
    /// limiter runs, and per-cookie partitions would be unbounded.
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

    /// <summary>
    /// Student/user import file work: template download, upload validation (each validation parses a
    /// whole Excel workbook in memory) and the rejected-rows workbook. Partitioned by user ID.
    /// </summary>
    public const string ImportFile = "ImportFileRateLimit";

    /// <summary>
    /// Import writes: submit, cancel and review of Hope School batches, and Admin bulk account creation.
    /// Each can create hundreds of accounts, activation emails or Coordinator notifications, so the
    /// budget is small. Partitioned by user ID.
    /// </summary>
    public const string ImportWrite = "ImportWriteRateLimit";

    /// <summary>
    /// AI Speaking voice (text-to-speech passthrough to pronunciation-service). The browser loads the
    /// audio with a plain &lt;audio&gt; element, which cannot send the bearer token, so the endpoint is
    /// anonymous and partitioned by client IP. The default leaves room for a class behind one NAT.
    /// </summary>
    public const string TextToSpeech = "TextToSpeechRateLimit";

    /// <summary>
    /// AI Speaking calls that reach Gemini or the pronunciation scorer (spoken turns, "Fix it" attempts,
    /// call reports). Partitioned by student ID, never by IP (a whole school shares one NAT address):
    /// a per-minute limit against scripts plus a daily cap on what one student can spend.
    /// </summary>
    public const string AiSpeaking = "AiSpeakingRateLimit";

    /// <summary>
    /// Class creation assistant chat turns (each one calls Gemini). Partitioned by user ID, never by IP: a
    /// per-minute limit against scripts plus a daily cap on what one coordinator can spend.
    /// </summary>
    public const string AiAssistant = "AiAssistantRateLimit";
}
