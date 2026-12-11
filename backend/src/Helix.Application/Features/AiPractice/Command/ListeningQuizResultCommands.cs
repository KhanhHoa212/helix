using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;

/// <summary>
/// Saves a finished listening quiz. Quizzes are not stored, so the browser sends back the protected answer key it got
/// with the quiz (<c>QuizToken</c>); the server opens it and grades the choices itself, so the stored score does not
/// depend on what the browser claims. The first-try score also goes to the learning ledger as Listening evidence, in the same save.
/// </summary>
public sealed record SubmitListeningQuizAttemptCommand(
    string VideoId,
    string? QuizToken,
    IReadOnlyList<ListeningQuizAnswerInput>? Answers) : IRequest<ListeningQuizAttemptResultDto>;

public sealed class SubmitListeningQuizAttemptCommandValidator : AbstractValidator<SubmitListeningQuizAttemptCommand>
{
    public SubmitListeningQuizAttemptCommandValidator()
    {
        RuleFor(x => x.VideoId).NotEmpty().Matches("^[A-Za-z0-9_-]{11}$");
        RuleFor(x => x.QuizToken).NotEmpty().MaximumLength(8000);
        RuleFor(x => x.Answers).NotEmpty().Must(a => a!.Count <= 20).WithMessage("Too many answers.");
        RuleForEach(x => x.Answers).ChildRules(answer =>
        {
            answer.RuleFor(a => a.QuestionId).NotEmpty().MaximumLength(10);
            answer.RuleFor(a => a.FirstChoice).InclusiveBetween(0, 3);
            answer.RuleFor(a => a.SecondChoice).InclusiveBetween(0, 3).When(a => a.SecondChoice.HasValue);
        });
    }
}

public sealed class SubmitListeningQuizAttemptCommandHandler
    : IRequestHandler<SubmitListeningQuizAttemptCommand, ListeningQuizAttemptResultDto>
{
    private const string Expired = "This quiz has expired. Start the video again for new questions.";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IListeningAnswerKeyProtector _keys;
    private readonly ILogger<SubmitListeningQuizAttemptCommandHandler>? _logger;

    public SubmitListeningQuizAttemptCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IListeningAnswerKeyProtector keys,
        ILogger<SubmitListeningQuizAttemptCommandHandler>? logger = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _keys = keys;
        _logger = logger;
    }

    public async Task<ListeningQuizAttemptResultDto> Handle(
        SubmitListeningQuizAttemptCommand request, CancellationToken cancellationToken)
    {
        var studentId = ListeningStudent.Id(_currentUser);
        // A key for another video or another student is treated like an expired one.
        var key = _keys.Unprotect(request.QuizToken ?? string.Empty);
        if (key is null || key.VideoId != request.VideoId || key.StudentId != studentId)
            throw new NotFoundException(Expired);

        var byId = (request.Answers ?? [])
            .GroupBy(a => a.QuestionId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        // A question left unanswered counts as wrong; a second try only counts after a wrong first one.
        var graded = key.Answers.Select(q =>
        {
            byId.TryGetValue(q.QuestionId, out var answer);
            var first = answer is not null && answer.FirstChoice == q.CorrectIndex;
            var second = !first && answer?.SecondChoice == q.CorrectIndex;
            return new
            {
                questionId = q.QuestionId,
                firstChoice = answer?.FirstChoice,
                secondChoice = first ? null : answer?.SecondChoice,
                firstTryCorrect = first,
                correct = first || second
            };
        }).ToList();

        var attempt = new ListeningQuizAttempt
        {
            StudentId = studentId,
            VideoId = request.VideoId,
            TotalQuestions = graded.Count,
            FirstTryCorrect = graded.Count(g => g.firstTryCorrect),
            FinalCorrect = graded.Count(g => g.correct),
            AnswersJson = JsonSerializer.Serialize(graded, Json),
            CreatedAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc))
        };
        _context.ListeningQuizAttempts.Add(attempt);
        await LearningActivity.RecordAsync(_context, studentId, Evidence(studentId, request.QuizToken!, key, attempt),
            token => _context.SaveChangesAsync(token), attempt.CreatedAt, cancellationToken, _logger);

        var previous = await _context.ListeningQuizAttempts.AsNoTracking()
            .Where(a => a.StudentId == studentId && a.VideoId == request.VideoId && a.Id != attempt.Id)
            .Select(a => a.FirstTryCorrect)
            .ToListAsync(cancellationToken);

        return new ListeningQuizAttemptResultDto(
            attempt.TotalQuestions,
            attempt.FirstTryCorrect,
            attempt.FinalCorrect,
            previous.Append(attempt.FirstTryCorrect).Max(),
            previous.Count + 1);
    }

    /// <summary>
    /// The quiz's ledger row: Listening, right at the first try over questions (a second try was helped by the first). The quiz is not
    /// stored, so its token names it: the same quiz sent again adds a new attempt but no second row, while a new quiz on the same video
    /// (new questions) is new evidence.
    /// </summary>
    internal static IReadOnlyCollection<LearningEvidenceDraft> Evidence(long studentId, string quizToken, ListeningAnswerKey key,
        ListeningQuizAttempt attempt)
    {
        if (attempt.TotalQuestions < 1) return [];
        var quiz = "listening-quiz:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(quizToken)))[..32];
        return
        [
            LearningActivity.Practice(
                studentId,
                EvidenceSources.ListeningQuiz,
                quiz,
                CompanionSkills.Listening,
                answered: attempt.TotalQuestions,
                correct: attempt.FirstTryCorrect,
                attempt.CreatedAt,
                quiz,
                new
                {
                    videoId = attempt.VideoId,
                    level = key.CefrLevel,
                    total = attempt.TotalQuestions,
                    firstTryCorrect = attempt.FirstTryCorrect,
                    finalCorrect = attempt.FinalCorrect,
                }),
        ];
    }
}

/// <summary>
/// Takes a video the student opened but never finished off their "recent" list. A finished video stays,
/// because its results are the student's history.
/// </summary>
public sealed record ForgetListeningVideoCommand(string VideoId) : IRequest;

public sealed class ForgetListeningVideoCommandValidator : AbstractValidator<ForgetListeningVideoCommand>
{
    public ForgetListeningVideoCommandValidator()
    {
        RuleFor(x => x.VideoId).NotEmpty().Matches("^[A-Za-z0-9_-]{11}$");
    }
}

public sealed class ForgetListeningVideoCommandHandler : IRequestHandler<ForgetListeningVideoCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public ForgetListeningVideoCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task Handle(ForgetListeningVideoCommand request, CancellationToken cancellationToken)
    {
        var studentId = ListeningStudent.Id(_currentUser);
        var finished = await _context.ListeningQuizAttempts.AnyAsync(
            a => a.StudentId == studentId && a.VideoId == request.VideoId, cancellationToken);
        if (finished) return;

        var row = await _context.StudentListeningVideos.FirstOrDefaultAsync(
            v => v.StudentId == studentId && v.VideoId == request.VideoId, cancellationToken);
        if (row is null) return;

        _context.StudentListeningVideos.Remove(row);
        await _context.SaveChangesAsync(cancellationToken);
    }
}

internal static class ListeningStudent
{
    public static long Id(ICurrentUserService currentUser) =>
        currentUser.IsAuthenticated && long.TryParse(currentUser.UserId, out var id)
            ? id
            : throw new UnauthorizedAccessException();
}
