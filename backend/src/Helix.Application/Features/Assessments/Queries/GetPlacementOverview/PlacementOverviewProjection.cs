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
    public DateTimeOffset? TestedAt { get; init; }
}
