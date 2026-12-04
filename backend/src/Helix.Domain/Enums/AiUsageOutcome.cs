namespace Helix.Domain.Enums;

/// <summary>How one AI operation ended. Content-free; maps to <c>ai_usage_events.outcome</c>.</summary>
public enum AiUsageOutcome
{
    Succeeded = 0,
    Failed = 1,
    /// <summary>The caller went away (request aborted); excluded from success rates.</summary>
    Canceled = 2
}
