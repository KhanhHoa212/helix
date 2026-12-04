namespace Helix.Infrastructure.Options;

/// <summary>Settings of the class creation assistant. The API key itself is <see cref="GeminiOptions.ApiKey"/>.</summary>
public sealed class AssistantOptions
{
    public const string SectionName = "Assistant";

    /// <summary>Model for the assistant. Empty = <see cref="GeminiOptions.Model"/>. Never <see cref="GeminiOptions.FastModel"/>, which is for speaking practice.</summary>
    public string? Model { get; set; }

    /// <summary>Comma-separated models tried in order after a failure. Empty = <see cref="GeminiOptions.FallbackModels"/>.</summary>
    public string? FallbackModels { get; set; }

    /// <summary>Thinking tokens for gemini-2.5-flash models: 0 turns thinking off, -1 lets the provider decide.</summary>
    public int ThinkingBudget { get; set; } = 0;

    /// <summary>Days a conversation's content is kept before it is purged.</summary>
    public int RetentionDays { get; set; } = 365;

    /// <summary>One shared time budget for every attempt of one chat turn (agent: 10 to 60, interpreter: 5 to 60).</summary>
    public int TimeoutSeconds { get; set; } = 60;

    /// <summary>
    /// Longest one model call of the agent may take before the next model is tried (used within 5 to 60). The turn budget
    /// still bounds the sum of all attempts, so a stuck primary model leaves the rest of <see cref="TimeoutSeconds"/> to the fallback.
    /// </summary>
    public int AttemptTimeoutSeconds { get; set; } = 30;

    /// <summary>Most model calls (tool round trips) in one chat turn. Used within 2 to 8.</summary>
    public int MaxToolHops { get; set; } = 6;
}
