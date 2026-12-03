using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// What one answered chat turn cost and how it went. Counts and timings only, never any text: it outlives
/// <see cref="AssistantMessage"/> rows, which are deleted with the conversation's content.
/// Maps to DB table: assistant_turn_metrics
/// </summary>
public class AssistantTurnMetric
{
    public long Id { get; set; }
    public long ConversationId { get; set; }
    public AssistantConversation Conversation { get; set; } = null!;

    public DateTimeOffset OccurredAt { get; set; }
    public AssistantTurnPath Path { get; set; }
    public string? Model { get; set; }
    public string? PromptVersion { get; set; }
    public bool Succeeded { get; set; }
    public string? ErrorCode { get; set; }
    public int? InputTokens { get; set; }
    public int? OutputTokens { get; set; }
    public int LatencyMs { get; set; }

    /// <summary>Number of model calls in the agent loop. Null for the interpreter.</summary>
    public short? ToolHops { get; set; }

    /// <summary>The agent answered or stopped on a model other than the first in its list.</summary>
    public bool UsedFallbackModel { get; set; }
}
