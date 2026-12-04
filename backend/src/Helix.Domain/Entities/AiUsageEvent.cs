using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// One finished AI operation: counts, tokens and timings only, never any prompt, answer, transcript or user text.
/// Content-free; maps to DB table: ai_usage_events
/// </summary>
public class AiUsageEvent
{
    public long Id { get; set; }
    public AiFeature Feature { get; set; }

    /// <summary>UTC, when the operation finished.</summary>
    public DateTimeOffset OccurredAt { get; set; }

    /// <summary>Vietnam-local day of <see cref="OccurredAt"/> (UTC+7); the reporting key.</summary>
    public DateOnly LocalDay { get; set; }

    /// <summary>Current user; null for background jobs.</summary>
    public long? UserId { get; set; }
    public User? User { get; set; }

    public AiUsageOutcome Outcome { get; set; }

    /// <summary>One of <see cref="Common.AiUsageErrorCodes"/>; null unless the operation failed.</summary>
    public string? ErrorCode { get; set; }

    /// <summary>Model of the last successful request, else of the last request. Null for self-hosted services.</summary>
    public string? Model { get; set; }

    /// <summary>Provider requests made (retries, hedges, fallbacks, tool hops, review passes).</summary>
    public short Requests { get; set; }

    /// <summary>Requests went to more than one distinct model.</summary>
    public bool UsedFallbackModel { get; set; }

    public int? InputTokens { get; set; }
    public int? OutputTokens { get; set; }
    public int? ThinkingTokens { get; set; }
    public int LatencyMs { get; set; }
}
