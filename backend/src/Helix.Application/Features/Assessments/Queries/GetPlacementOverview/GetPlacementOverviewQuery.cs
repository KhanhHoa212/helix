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
    CourseLevel? SuggestedLevel,
    CefrLevel? CefrLevel,
    DateTimeOffset? TestedAt);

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
    int BeginnerCount,
    int ElementaryCount,
    int IntermediateCount,
    decimal AveragePercent);

public record PlacementOverviewResponse(
    IReadOnlyList<PlacementOverviewRow> Items,
    PlacementOverviewSummary Summary,
    int PageNumber,
    int PageSize,
    int TotalCount,
    int TotalPages);

public record GetPlacementOverviewQuery(
    CourseLevel? Level = null,
    string? Search = null,
    PlacementProgressStatus? Status = null,
    int PageNumber = 1,
    int PageSize = 20,
    long? ProgramId = null) : IRequest<PlacementOverviewResponse>;
