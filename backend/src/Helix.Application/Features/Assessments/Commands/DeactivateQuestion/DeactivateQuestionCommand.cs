using MediatR;

namespace Helix.Application.Features.Assessments.Commands.DeactivateQuestion;

public record DeactivateQuestionCommand(
    long QuestionId,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<Unit>;
