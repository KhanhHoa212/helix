namespace Helix.Application.Common.Exceptions;

/// <summary>
/// The AI provider refused the request because a request quota is used up (HTTP 429).
/// <see cref="Code"/> tells a daily quota (retry tomorrow) from a short rate limit (retry in a minute).
/// </summary>
public sealed class AiQuotaExceededException : Exception
{
    public const string DailyQuotaCode = "AI_DAILY_QUOTA";
    public const string RateLimitCode = "AI_RATE_LIMITED";

    public string Code { get; }

    public AiQuotaExceededException(string message, string code) : base(message) => Code = code;
}
