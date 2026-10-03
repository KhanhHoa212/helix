using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptStage;

public record AttemptStageDto(
    long AttemptId,
    long AssessmentId,
    short Stage,
    bool IsLastStage,
    short TotalStages,
    IReadOnlyList<AttemptQuestionDto> Questions);

public record GetAttemptStageQuery(long AttemptId) : IRequest<AttemptStageDto>;
