using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Contracts.Services;

public sealed record AssistantHistoryLine(AssistantMessageRole Role, string Text);

public sealed record AssistantInterpretationRequest(
    string Message,
    DateOnly Today,
    string Language,
    ClassAssistantDraft Draft,
    IReadOnlyList<AssistantHistoryLine> RecentMessages,
    IReadOnlyList<AssistantCourseOption> Courses,
    IReadOnlyList<TimetableSlot> Timetable,
    bool TimetableConfigured,
    IReadOnlyList<AssistantProgramOption>? Programs = null);

/// <summary>Interpretation is null when the call failed; ErrorCode then says why.</summary>
public sealed record AssistantInterpretationResult(
    AssistantInterpretation? Interpretation,
    string Model,
    int? InputTokens,
    int? OutputTokens,
    int LatencyMs,
    string? ErrorCode);

public static class AssistantErrorCodes
{
    public const string NotConfigured = "ASSISTANT_NOT_CONFIGURED";
    public const string Failed = "ASSISTANT_AI_FAILED";
    /// <summary>The turn budget or the last model attempt ran out of time: the provider was slow, not broken.</summary>
    public const string Timeout = "ASSISTANT_AI_TIMEOUT";
    public const string InvalidResult = "ASSISTANT_AI_INVALID_RESULT";
}

/// <summary>
/// Reads one coordinator message into draft fields. It writes nothing and never returns prose for the user.
/// </summary>
public interface IClassAssistantInterpreter
{
    bool IsConfigured { get; }

    Task<AssistantInterpretationResult> InterpretAsync(AssistantInterpretationRequest request, CancellationToken ct);
}
