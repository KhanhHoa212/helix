using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetStudentPlacementHistory;

public record StudentPlacementHistoryItem(
    long AttemptId,
    long AssessmentId,
    string AssessmentTitle,
    decimal TotalScore,
    decimal MaxScore,
    decimal Percent,
    string SuggestedLevel,
    string CefrLevel,
    DateTimeOffset TestedAt);

public record GetStudentPlacementHistoryQuery(long StudentId, long? ProgramId = null)
    : IRequest<IReadOnlyList<StudentPlacementHistoryItem>>;
