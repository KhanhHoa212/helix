using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.UpdateQuestion;

public record UpdateQuestionOptionInput(long? OptionId, string Content, bool IsCorrect);

public record UpdateQuestionCommand(
    long QuestionId,
    string Content,
    decimal Points,
    QuestionType Type,
    bool AllowPracticeReuse,
    string? AudioStorageKey,
    string? AudioTranscript,
    int AllowedPlays,
    IReadOnlyList<UpdateQuestionOptionInput> Options,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<Unit>;
