using Helix.Application.Features.ClassAssistant.Drafts;

namespace Helix.Application.Contracts.Services;

public sealed record AssistantReplyWriterContext(
    string Language,
    string CoordinatorMessage,
    AssistantIntent Intent,
    DraftTarget ActiveTarget,
    bool IsBundle,
    bool CreatingProgram,
    bool CreatingCourse,
    IReadOnlyList<string> ChangedThisTurn,
    IReadOnlyList<string> KnownSummaryNonPii,
    string? AskingField,
    IReadOnlyList<string> MissingFields,
    IReadOnlyList<string> BlockingIssuesNonPii,
    IReadOnlyList<string> WarningIssuesNonPii,
    IReadOnlyList<string> AvailableChoiceLabelsNonPii,
    bool HasMentorChoices,
    bool CanConfirm,
    int? SessionsPreviewCount,
    bool MentorDeferred,
    bool HasMentorSelected,
    string? EffectiveProgramPeriod,
    IReadOnlyList<string> RecentCoordinatorMessages,
    string FallbackReply);

public sealed record AssistantReplyWriteResult(
    string? Text,
    string? Model,
    int? InputTokens,
    int? OutputTokens,
    int LatencyMs);

/// <summary>
/// Generates warm, natural conversational replies for the academic assistant, strictly grounded on verified server
/// state and free of any mentor PII. Implementations fall back to <see cref="AssistantReplyWriterContext.FallbackReply"/>
/// on errors or invalid output.
/// </summary>
public interface IClassAssistantReplyWriter
{
    bool IsConfigured { get; }

    Task<AssistantReplyWriteResult> WriteReplyAsync(AssistantReplyWriterContext context, CancellationToken ct);
}
