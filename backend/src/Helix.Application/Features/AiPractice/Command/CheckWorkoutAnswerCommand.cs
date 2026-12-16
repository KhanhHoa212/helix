using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;

namespace Helix.Application.Features.AiPractice.Commands.CheckWorkoutAnswer;

/// <summary>
/// Checks one answer of a mistake-review set as soon as it is given, against the set's protected key (slice 3.2). The browser gets the
/// questions without their answers, and learns the right answer and the explanation only here. The first choice for a question is the
/// one that counts: checking it again answers for that first choice, and the submit grades the set by it
/// (<see cref="IWorkoutFirstAnswers"/>). Nothing is saved: the mistakes and the ledger change once the set is submitted.
/// </summary>
public sealed record CheckWorkoutAnswerCommand(string WorkoutToken, string QuestionId, string OptionId) : IRequest<WorkoutAnswerCheckDto>;

public sealed class CheckWorkoutAnswerCommandValidator : AbstractValidator<CheckWorkoutAnswerCommand>
{
    public CheckWorkoutAnswerCommandValidator()
    {
        RuleFor(x => x.WorkoutToken).NotEmpty().MaximumLength(WorkoutAnswers.MaxTokenLength);
        RuleFor(x => x.QuestionId).NotEmpty().MaximumLength(40);
        RuleFor(x => x.OptionId).NotEmpty().MaximumLength(40);
    }
}

public sealed class CheckWorkoutAnswerCommandHandler : IRequestHandler<CheckWorkoutAnswerCommand, WorkoutAnswerCheckDto>
{
    private const string Expired = "This review set has expired. Ask for a new set.";

    private readonly ICurrentUserService _currentUser;
    private readonly IWorkoutAnswerKeyProtector _keys;
    private readonly IWorkoutFirstAnswers _firstAnswers;

    public CheckWorkoutAnswerCommandHandler(ICurrentUserService currentUser, IWorkoutAnswerKeyProtector keys, IWorkoutFirstAnswers firstAnswers)
    {
        _currentUser = currentUser;
        _keys = keys;
        _firstAnswers = firstAnswers;
    }

    public Task<WorkoutAnswerCheckDto> Handle(CheckWorkoutAnswerCommand request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        // A key written for another student is treated like an expired one, as when the set is submitted.
        var key = _keys.Unprotect(request.WorkoutToken);
        if (key is null || key.StudentId != studentId)
            throw new NotFoundException(Expired);

        var question = key.Questions.FirstOrDefault(q =>
                           string.Equals(q.QuestionId, request.QuestionId.Trim(), StringComparison.OrdinalIgnoreCase))
                       ?? throw new NotFoundException("This question is not in the review set.");

        var chosen = _firstAnswers.Remember(key.WorkoutId, question.QuestionId, request.OptionId.Trim());
        return Task.FromResult(new WorkoutAnswerCheckDto(
            question.QuestionId, chosen, WorkoutAnswers.IsRight(question, chosen), question.AcceptedAnswers, question.Explanation));
    }
}
