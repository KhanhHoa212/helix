namespace Helix.Application.Contracts.Services;

/// <summary>What a chat turn is doing right now. Fixed vocabulary only: never user text, tool arguments or names.</summary>
public enum AssistantProgressKind
{
    /// <summary>A model call is starting.</summary>
    Thinking,
    /// <summary>A backend tool is about to run.</summary>
    ToolStarted,
    /// <summary>The reply is being saved.</summary>
    Saving
}

/// <param name="Kind">What is happening.</param>
/// <param name="Tool">For <see cref="AssistantProgressKind.ToolStarted"/>: one of <see cref="AssistantToolNames.Known"/> or "unknown".</param>
/// <param name="Hop">1-based model call number, when the step belongs to one.</param>
public sealed record AssistantProgressStep(AssistantProgressKind Kind, string? Tool = null, int? Hop = null)
{
    public static AssistantProgressStep Thinking(int hop) => new(AssistantProgressKind.Thinking, null, hop);

    public static AssistantProgressStep ToolStarted(string toolName, int hop) =>
        new(AssistantProgressKind.ToolStarted, AssistantToolNames.Normalize(toolName), hop);

    public static AssistantProgressStep Saving { get; } = new(AssistantProgressKind.Saving);
}

/// <summary>The tools the agent declares. A name a model invents is reported as "unknown", never by its own text.</summary>
public static class AssistantToolNames
{
    public const string Unknown = "unknown";

    public static readonly IReadOnlyList<string> Known =
    [
        "get_school_catalog", "check_mentor_availability", "select_existing_program_or_course", "configure_new_program_draft",
        "configure_new_course_draft", "configure_class_draft", "manage_conversation_flow", "get_class_details", "get_mentor_schedule",
        "query_school_data", "update_existing_record"
    ];

    /// <summary>
    /// Read-only lookup tools that answer a question. <c>get_school_catalog</c> is not one of them: it is also the first
    /// step of the create flows, where the draft fallback is the right answer.
    /// </summary>
    public static readonly IReadOnlySet<string> Lookups = new HashSet<string>
    {
        "get_class_details", "get_mentor_schedule", "check_mentor_availability", "query_school_data"
    };

    public static bool IsLookup(string? name) => name is not null && Lookups.Contains(name);

    public static string Normalize(string? name) =>
        name is not null && Known.Contains(name) ? name : Unknown;
}

/// <summary>
/// Receives the steps of one chat turn so a client can show live progress. Reporting is best effort and must never
/// change the turn: the default implementation does nothing.
/// </summary>
public interface IAssistantTurnProgress
{
    ValueTask ReportAsync(AssistantProgressStep step, CancellationToken ct);
}

public sealed class NoOpAssistantTurnProgress : IAssistantTurnProgress
{
    public static NoOpAssistantTurnProgress Instance { get; } = new();

    public ValueTask ReportAsync(AssistantProgressStep step, CancellationToken ct) => ValueTask.CompletedTask;
}
