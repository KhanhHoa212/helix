using Helix.Application.Features.ClassAssistant.Queries.GetStats;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Queries.GetReport;

/// <summary>One Vietnam-local day of the period. Records created are counted on the day they were made.</summary>
public sealed record ClassAssistantDailyPointDto(
    DateOnly Date,
    int ConversationsStarted,
    int ProgramsCreated,
    int CoursesCreated,
    int ClassesCreated,
    int Turns,
    int FailedTurns);

/// <summary>Turns answered by one path, model and prompt version. Latency is over successful turns only.</summary>
public sealed record ClassAssistantModelRowDto(
    AssistantTurnPath Path,
    string? Model,
    string? PromptVersion,
    int Turns,
    int Succeeded,
    double SuccessRate,
    double? AverageLatencySeconds,
    double? P95LatencySeconds,
    long InputTokens,
    long OutputTokens,
    double? AverageToolHops,
    int FallbackModelTurns);

public sealed record ClassAssistantErrorRowDto(string ErrorCode, int Count);

public sealed record ClassAssistantFeedbackDto(int ThumbsUp, int ThumbsDown, double? PositiveRate);

/// <summary>
/// The Admin report. Counts, timings and tokens only: no field can carry the text of a chat, a draft or a title.
/// </summary>
public sealed record ClassAssistantReportDto(
    int Days,
    DateTimeOffset PeriodStart,
    ClassAssistantStatsDto Summary,
    ClassAssistantStatsDto Previous,
    IReadOnlyList<ClassAssistantDailyPointDto> Daily,
    IReadOnlyList<ClassAssistantModelRowDto> ByModel,
    IReadOnlyList<ClassAssistantErrorRowDto> Errors,
    ClassAssistantFeedbackDto Feedback,
    DateTimeOffset? MetricsSince);

public sealed record GetClassAssistantReportQuery(int Days = 30) : IRequest<ClassAssistantReportDto>;
