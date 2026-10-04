using MediatR;

namespace Helix.Application.Features.Assessments.Commands.SaveAnswers;

public record AnswerInput(long QuestionId, IReadOnlyList<long> SelectedOptionIds);

public record SaveAnswersCommand(long AttemptId, IReadOnlyList<AnswerInput> Answers) : IRequest<Unit>;
