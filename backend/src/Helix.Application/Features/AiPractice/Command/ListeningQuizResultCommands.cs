using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;

/// <summary>
/// Saves a finished listening quiz. The server grades the choices against the saved quiz, so the
/// stored score does not depend on what the browser claims.
/// </summary>
/// <remarks><c>CefrLevel</c> is the level of the quiz the student answered (sent back from the quiz).</remarks>
public sealed record SubmitListeningQuizAttemptCommand(
    string VideoId,
    IReadOnlyList<ListeningQuizAnswerInput>? Answers,
    string? CefrLevel = null) : IRequest<ListeningQuizAttemptResultDto>;

public sealed class SubmitListeningQuizAttemptCommandValidator : AbstractValidator<SubmitListeningQuizAttemptCommand>
{
    public SubmitListeningQuizAttemptCommandValidator()
    {
        RuleFor(x => x.VideoId).NotEmpty().Matches("^[A-Za-z0-9_-]{11}$");
        RuleFor(x => x.Answers).NotEmpty().Must(a => a!.Count <= 20).WithMessage("Too many answers.");
        RuleFor(x => x.CefrLevel).MaximumLength(10);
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
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public SubmitListeningQuizAttemptCommandHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<ListeningQuizAttemptResultDto> Handle(
        SubmitListeningQuizAttemptCommand request, CancellationToken cancellationToken)
    {
        var studentId = ListeningStudent.Id(_currentUser);
        var quiz = await ListeningQuizLookup.FindAsync(_context, request.VideoId, request.CefrLevel, tracked: false, cancellationToken)
            ?? throw new NotFoundException("This quiz is no longer available. Open the video again.");

        var questions = await ListeningQuizReading.VisibleQuestionsAsync(_context, quiz, cancellationToken);
        var byId = (request.Answers ?? [])
            .GroupBy(a => a.QuestionId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        // A question left unanswered counts as wrong; a second try only counts after a wrong first one.
        var graded = questions.Select(q =>
        {
            byId.TryGetValue(q.Id, out var answer);
            var first = answer is not null && answer.FirstChoice == q.CorrectIndex;
            var second = !first && answer?.SecondChoice == q.CorrectIndex;
            return new
            {
                questionId = q.Id,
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
        await _context.SaveChangesAsync(cancellationToken);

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

/// <summary>
/// A student says a question has a problem. When enough different students report the same question
/// it is hidden; if that leaves too few questions, the quiz is removed and written again next time.
/// </summary>
public sealed record ReportListeningQuestionCommand(
    string VideoId,
    string QuestionId,
    string Reason,
    string? CefrLevel = null) : IRequest<ReportListeningQuestionResultDto>;

public sealed class ReportListeningQuestionCommandValidator : AbstractValidator<ReportListeningQuestionCommand>
{
    public static readonly string[] Reasons = ["wrong_answer", "not_in_video", "unclear"];

    public ReportListeningQuestionCommandValidator()
    {
        RuleFor(x => x.VideoId).NotEmpty().Matches("^[A-Za-z0-9_-]{11}$");
        RuleFor(x => x.QuestionId).NotEmpty().MaximumLength(10);
        RuleFor(x => x.Reason).Must(r => Reasons.Contains(r)).WithMessage("Choose what is wrong with the question.");
        RuleFor(x => x.CefrLevel).MaximumLength(10);
    }
}

public sealed class ReportListeningQuestionCommandHandler
    : IRequestHandler<ReportListeningQuestionCommand, ReportListeningQuestionResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public ReportListeningQuestionCommandHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<ReportListeningQuestionResultDto> Handle(
        ReportListeningQuestionCommand request, CancellationToken cancellationToken)
    {
        var studentId = ListeningStudent.Id(_currentUser);
        var quiz = await ListeningQuizLookup.FindAsync(_context, request.VideoId, request.CefrLevel, tracked: true, cancellationToken)
            ?? throw new NotFoundException("This quiz is no longer available.");
        var questions = ListeningQuizReading.AllQuestions(quiz);
        if (!questions.Any(q => string.Equals(q.Id, request.QuestionId, StringComparison.OrdinalIgnoreCase)))
            throw new NotFoundException("This question is no longer in the quiz.");

        var alreadyReported = await _context.ListeningQuestionReports.AnyAsync(
            r => r.QuizId == quiz.Id && r.QuestionId == request.QuestionId && r.StudentId == studentId,
            cancellationToken);
        if (!alreadyReported)
        {
            _context.ListeningQuestionReports.Add(new ListeningQuestionReport
            {
                QuizId = quiz.Id,
                QuestionId = request.QuestionId,
                StudentId = studentId,
                Reason = request.Reason,
                CreatedAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc))
            });
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException)
            {
                // The same student reported twice at once; one report is kept.
            }
        }

        var hidden = await ListeningQuizReading.HiddenQuestionIdsAsync(_context, quiz.Id, cancellationToken);
        var isHidden = hidden.Contains(request.QuestionId);
        if (isHidden && questions.Count - hidden.Count < ListeningQuizRules.MinValidQuestions)
        {
            // Too few good questions left: drop the quiz (its reports go with it) so it is written again.
            _context.ListeningQuizzes.Remove(quiz);
            await _context.SaveChangesAsync(cancellationToken);
        }

        return new ReportListeningQuestionResultDto(isHidden);
    }
}

/// <summary>
/// The quiz a student answered: the one for the level the quiz was written for. Without a level (an older page), the
/// newest quiz of the video.
/// </summary>
internal static class ListeningQuizLookup
{
    public static Task<ListeningQuiz?> FindAsync(
        IApplicationDbContext context, string videoId, string? cefrLevel, bool tracked, CancellationToken cancellationToken)
    {
        IQueryable<ListeningQuiz> quizzes = tracked ? context.ListeningQuizzes : context.ListeningQuizzes.AsNoTracking();
        quizzes = quizzes.Where(q => q.VideoId == videoId);
        var level = ListeningLevel.Normalize(cefrLevel);
        return level is null
            ? quizzes.OrderByDescending(q => q.CreatedAt).FirstOrDefaultAsync(cancellationToken)
            : quizzes.FirstOrDefaultAsync(q => q.CefrLevel == level, cancellationToken);
    }
}

internal static class ListeningStudent
{
    public static long Id(ICurrentUserService currentUser) =>
        currentUser.IsAuthenticated && long.TryParse(currentUser.UserId, out var id)
            ? id
            : throw new UnauthorizedAccessException();
}
