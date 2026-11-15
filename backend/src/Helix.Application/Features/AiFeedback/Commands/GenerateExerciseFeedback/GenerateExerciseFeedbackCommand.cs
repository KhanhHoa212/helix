using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;

public record GenerateExerciseFeedbackCommand(
    long AssignmentId,
    IReadOnlyList<string>? QuestionIds = null
) : IRequest<GenerateFeedbackResultDto>;
