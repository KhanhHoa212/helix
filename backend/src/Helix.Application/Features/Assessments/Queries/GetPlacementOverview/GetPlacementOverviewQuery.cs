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
    string? EstimationStatus = null);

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
    int TotalPages);

public record GetPlacementOverviewQuery(
    string? Search = null,
    PlacementProgressStatus? Status = null,
    int PageNumber = 1,
    int PageSize = 20,
    long? ProgramId = null,
    bool? HasResult = null) : IRequest<PlacementOverviewResponse>;
