using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.AddQuestion;

public record QuestionOptionInput(string Content, bool IsCorrect);

public record AddQuestionCommand(
    long AssessmentId,
    int SkillAreaId,
    CourseLevel Level,
    QuestionType Type,
    string Content,
    decimal Points,
    QuestionVisibility Visibility,
    bool AllowPracticeReuse,
    short Stage,
    string? AudioStorageKey,
    string? AudioTranscript,
    int AllowedPlays,
    IReadOnlyList<QuestionOptionInput> Options) : IRequest<long>;
