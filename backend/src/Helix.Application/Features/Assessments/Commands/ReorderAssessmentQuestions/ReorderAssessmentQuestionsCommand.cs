using MediatR;

namespace Helix.Application.Features.Assessments.Commands.ReorderAssessmentQuestions;

public record ReorderAssessmentQuestionsCommand(
    long AssessmentId,
    IReadOnlyList<long> QuestionIds,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<Unit>;
