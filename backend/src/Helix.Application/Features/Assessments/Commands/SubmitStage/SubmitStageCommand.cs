using Helix.Application.Features.Assessments.DTOs;
using Helix.Application.Features.Assessments.Queries.GetAttemptStage;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.SubmitStage;

public record SubmitStageResult(
    bool IsComplete,
    AttemptStageDto? NextStage,
    AttemptResultDto? Result);

public record SubmitStageCommand(long AttemptId) : IRequest<SubmitStageResult>;
