using Helix.Domain.Enums;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

internal sealed class PlacementOverviewProjection
{
    public long StudentId { get; init; }
    public string FullName { get; init; } = "";
    public string Email { get; init; } = "";
    public PlacementProgressStatus Status { get; init; }
    public long? AttemptId { get; init; }
    public long? AssessmentId { get; init; }
    public string? AssessmentTitle { get; init; }
    public decimal? Percent { get; init; }
    public CourseLevel? SuggestedLevel { get; init; }
    public CefrLevel? CefrLevel { get; init; }
    public string? SkillScores { get; init; }
    public bool HasResult { get; init; }
    public decimal? TotalScore { get; init; }
    public decimal? MaxScore { get; init; }
    public DateTimeOffset? StartedAt { get; init; }
    public DateTimeOffset? TestedAt { get; init; }
    public bool IsAdaptive { get; init; }
    public string? EstimatedCefr { get; init; }
    public string? EstimationStatus { get; init; }
}

internal struct PlacementScoreFact
{
    public long StudentId { get; init; }
    public long AttemptId { get; init; }
    public long AssessmentId { get; init; }
    public string? AssessmentTitle { get; init; }
    public decimal? Percent { get; init; }
    public decimal? TotalScore { get; init; }
    public decimal? MaxScore { get; init; }
    public CourseLevel? SuggestedLevel { get; init; }
    public CefrLevel? CefrLevel { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public bool IsAdaptive { get; init; }
    public string? EstimatedCefr { get; init; }
    public string? EstimationStatus { get; init; }
}
