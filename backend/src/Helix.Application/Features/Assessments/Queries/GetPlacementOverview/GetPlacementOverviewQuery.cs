using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

public record PlacementOverviewRow(
    long StudentId,
    string FullName,
    string Email,
    decimal Percent,
    CourseLevel SuggestedLevel,
    CefrLevel CefrLevel,
    DateTimeOffset TestedAt);

public record PlacementOverviewSummary(
    int TestedCount,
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
    int PageNumber = 1,
    int PageSize = 20) : IRequest<PlacementOverviewResponse>;
