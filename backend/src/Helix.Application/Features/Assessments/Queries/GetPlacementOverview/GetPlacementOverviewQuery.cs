using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

public record PlacementOverviewRow(
    long StudentId,
    string FullName,
    string Email,
    PlacementProgressStatus Status,
    long? AttemptId,
    long? AssessmentId,
    string? AssessmentTitle,
    decimal? Percent,
    DateTimeOffset? TestedAt,
    string? SkillScores = null,
    bool HasResult = false,
    decimal? TotalScore = null,
    decimal? MaxScore = null,
    DateTimeOffset? StartedAt = null,
    string? EstimatedCefr = null,
    string? EstimationStatus = null,
    // The student's level now by the shared rule (CurrentLevelRule), which looks at earlier results too, and whether a lower latest result is
    // waiting for a second one. EstimatedCefr stays what the latest result alone said.
    string? CurrentCefr = null,
    bool LevelHolding = false);

public enum PlacementProgressStatus
{
    NotStarted = 0,
    InProgress = 1,
    Completed = 2,
    Expired = 3
}

public record PlacementOverviewSummary(
    int TotalStudents,
    int NotStartedCount,
    int InProgressCount,
    int CompletedCount,
    int ExpiredCount,
    int ResultCount = 0);

public record PlacementOverviewResponse(
    IReadOnlyList<PlacementOverviewRow> Items,
    PlacementOverviewSummary Summary,
    int PageNumber,
    int PageSize,
    int TotalCount,
    int TotalPages,
    // How many students in scope sit at each level, by their latest result. Counted over the whole scope, not the page.
    IReadOnlyList<PlacementCefrCount>? CefrCounts = null);

public record PlacementCefrCount(string Level, int Count);

public record GetPlacementOverviewQuery(
    string? Search = null,
    PlacementProgressStatus? Status = null,
    int PageNumber = 1,
    int PageSize = 20,
    long? ProgramId = null,
    bool? HasResult = null,
    string? Cefr = null) : IRequest<PlacementOverviewResponse>;
