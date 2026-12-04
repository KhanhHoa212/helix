namespace Helix.Domain.Common;

/// <summary>
/// Generic, cross-feature failure codes stored in <c>ai_usage_events.error_code</c>. Content-free.
/// </summary>
public static class AiUsageErrorCodes
{
    public const string Timeout = "AI_TIMEOUT";
    public const string RateLimited = "AI_RATE_LIMITED";
    public const string QuotaExhausted = "AI_QUOTA_EXHAUSTED";
    public const string Unavailable = "AI_UNAVAILABLE";
    public const string AccessDenied = "AI_ACCESS_DENIED";
    public const string ModelUnavailable = "AI_MODEL_UNAVAILABLE";
    public const string RequestFailed = "AI_REQUEST_FAILED";
    public const string InvalidResponse = "AI_INVALID_RESPONSE";
    public const string NotSent = "AI_NOT_SENT";
    public const string Failed = "AI_FAILED";

    public static IReadOnlyList<string> All { get; } =
    [
        Timeout, RateLimited, QuotaExhausted, Unavailable, AccessDenied,
        ModelUnavailable, RequestFailed, InvalidResponse, NotSent, Failed
    ];
}
