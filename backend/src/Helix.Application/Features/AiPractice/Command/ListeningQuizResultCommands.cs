using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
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
            answer.RuleFor(a => a.FirstChoice)
                .Must((a, _) => a.FirstChoice.HasValue || a.First is not null)
                .WithMessage("Each answer needs a first try.");
            answer.RuleFor(a => a.FirstChoice).InclusiveBetween(0, 3).When(a => a.FirstChoice.HasValue);
            answer.RuleFor(a => a.SecondChoice).InclusiveBetween(0, 3).When(a => a.SecondChoice.HasValue);
            answer.RuleFor(a => a.First!).SetValidator(new ListeningResponseInputValidator()).When(a => a.First is not null);
            answer.RuleFor(a => a.Second!).SetValidator(new ListeningResponseInputValidator()).When(a => a.Second is not null);
        });
    }
}

/// <summary>The shape of one try: an option of four, an order of at most four items, at most two typed entries.</summary>
public sealed class ListeningResponseInputValidator : AbstractValidator<ListeningResponseInput>
{
    private const int MaxTypedLength = 300;

    public ListeningResponseInputValidator()
    {
        RuleFor(r => r.Choice).InclusiveBetween(0, 3).When(r => r.Choice.HasValue);
        RuleFor(r => r.Order).Must(o => o is null || o.Count <= 4).WithMessage("Too many items in the order.");
        RuleForEach(r => r.Order).InclusiveBetween(0, 3);
        RuleFor(r => r.Texts)
            .Must(t => t is null || t.Count <= ListeningQuizRules.MaxGaps)
            .WithMessage("Too many typed answers.");
        RuleForEach(r => r.Texts).MaximumLength(MaxTypedLength);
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

        // A database without the quiz id column (its migration not applied yet, as on a shared database waiting for a
        // reviewed upgrade) cannot tell a quiz sent twice: there it is saved as before quizzes had an id.
        var keepsQuizIds = await _context.HasListeningQuizIdSchemaAsync(cancellationToken);

        // A quiz is saved once. Sending it again (a retry after a lost response, or the same questions answered again)
        // returns what was saved the first time, so it can neither raise the best score nor add an attempt.
        if (keepsQuizIds && await SavedAttemptAsync(studentId, key.QuizId, cancellationToken) is { } saved)
            return await ResultAsync(saved, cancellationToken);

        var graded = ListeningGrading.Grade(key.Answers, request.Answers ?? []);
        var attempt = new ListeningQuizAttempt
        {
            StudentId = studentId,
            VideoId = request.VideoId,
            QuizId = key.QuizId,
            TotalQuestions = graded.Count,
            FirstTryCorrect = graded.Count(g => g.FirstTryCorrect),
            FinalCorrect = graded.Count(g => g.Correct),
            AnswersJson = JsonSerializer.Serialize(graded, Json),
            CreatedAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc))
        };
        if (!keepsQuizIds)
        {
            attempt.QuizId = null;
            attempt.Id = await _context.InsertListeningQuizAttemptWithoutQuizIdAsync(attempt, cancellationToken);
            await RecordEvidenceAsync(studentId, request.QuizToken!, key, attempt, token => _context.SaveChangesAsync(token),
                cancellationToken);
            return await ResultAsync(attempt, cancellationToken);
        }

        _context.ListeningQuizAttempts.Add(attempt);
        try
        {
            // The attempt and its ledger row are saved together.
            await RecordEvidenceAsync(studentId, request.QuizToken!, key, attempt, token => _context.SaveChangesAsync(token),
                cancellationToken);
        }
        catch (DbUpdateException) when (key.QuizId is not null)
        {
            // Two submits of one quiz at the same moment: the unique index kept the other one, so return it.
            var raced = await SavedAttemptAsync(studentId, key.QuizId, cancellationToken);
            if (raced is null) throw;
            return await ResultAsync(raced, cancellationToken);
        }

        return await ResultAsync(attempt, cancellationToken);
    }

    private Task RecordEvidenceAsync(long studentId, string quizToken, ListeningAnswerKey key, ListeningQuizAttempt attempt,
        Func<CancellationToken, Task> save, CancellationToken cancellationToken) =>
        LearningActivity.RecordAsync(_context, studentId, Evidence(studentId, quizToken, key, attempt), save, attempt.CreatedAt,
            cancellationToken, _logger);

    private async Task<ListeningQuizAttempt?> SavedAttemptAsync(
        long studentId, string? quizId, CancellationToken cancellationToken) =>
        quizId is null
            ? null
            : await _context.ListeningQuizAttempts.AsNoTracking()
                .FirstOrDefaultAsync(a => a.StudentId == studentId && a.QuizId == quizId, cancellationToken);

    /// <summary>The attempt's own score, and the best of all the student's attempts at the video (as a share).</summary>
    private async Task<ListeningQuizAttemptResultDto> ResultAsync(
        ListeningQuizAttempt attempt, CancellationToken cancellationToken)
    {
        var others = await _context.ListeningQuizAttempts.AsNoTracking()
            .Where(a => a.StudentId == attempt.StudentId && a.VideoId == attempt.VideoId && a.Id != attempt.Id)
            .Select(a => new { a.FirstTryCorrect, a.TotalQuestions })
            .ToListAsync(cancellationToken);
        var own = new ListeningScore(attempt.FirstTryCorrect, attempt.TotalQuestions);
        var best = ListeningScores.Best(others
            .Select(a => new ListeningScore(a.FirstTryCorrect, a.TotalQuestions))
            .Append(own)) ?? own;

        return new ListeningQuizAttemptResultDto(
            attempt.TotalQuestions,
            attempt.FirstTryCorrect,
            attempt.FinalCorrect,
            best.FirstTryCorrect,
            others.Count + 1,
            best.TotalQuestions);
    }

    /// <summary>
    /// The quiz's ledger row: Listening, right at the first try over questions (a second try was helped by the first). Its token names
    /// it, as in the rows written before quizzes had an id: the same quiz sent again adds no second row, while a new quiz on the same
    /// video (new questions) is new evidence.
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
/// How the server grades a listening quiz from its answer key, whatever the browser sent. The browser applies the same
/// rules (listeningAnswers.ts) to say right or wrong at once; this grade is the one that is saved.
/// </summary>
public static class ListeningGrading
{
    /// <summary>A key written before option counts were kept: its questions are treated as four options.</summary>
    private const int DefaultOptionCount = 4;

    /// <summary>One graded question, as it is kept in <see cref="ListeningQuizAttempt.AnswersJson"/>.</summary>
    public sealed record GradedAnswer(
        string QuestionId,
        string Kind,
        ListeningResponseInput? First,
        ListeningResponseInput? Second,
        bool FirstTryCorrect,
        bool Correct);

    /// <summary>
    /// Grades each question of the key. A question left unanswered, or answered in a shape it does not take (an option it
    /// does not have, an order that is not of its items, the wrong number of typed gaps), is wrong. A second try counts
    /// only after a wrong first one and only when it is different from the first. A chosen option gets a second try only
    /// while more than one option is left, so the true/false questions of older keys have none.
    /// </summary>
    public static IReadOnlyList<GradedAnswer> Grade(
        IReadOnlyList<ListeningAnswerKeyItem> key,
        IEnumerable<ListeningQuizAnswerInput?> answers)
    {
        var byId = answers
            .OfType<ListeningQuizAnswerInput>()
            .Where(a => !string.IsNullOrWhiteSpace(a.QuestionId))
            .GroupBy(a => a.QuestionId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        return key.Select(q =>
        {
            byId.TryGetValue(q.QuestionId, out var answer);
            var first = Answered(q, answer?.First ?? Choice(answer?.FirstChoice));
            var firstRight = first is not null && IsRight(q, first);
            var second = first is not null && !firstRight && HasSecondTry(q) &&
                         Answered(q, answer?.Second ?? Choice(answer?.SecondChoice)) is { } again && !Same(first, again)
                ? again
                : null;
            return new GradedAnswer(
                q.QuestionId,
                q.Kind ?? ListeningQuizRules.MultipleChoice,
                first,
                second,
                firstRight,
                firstRight || (second is not null && IsRight(q, second)));
        }).ToList();
    }

    private static ListeningResponseInput? Choice(int? choice) => choice is { } c ? new ListeningResponseInput(Choice: c) : null;

    private static int OptionCount(ListeningAnswerKeyItem q) => q.OptionCount > 0 ? q.OptionCount : DefaultOptionCount;

    private static bool HasSecondTry(ListeningAnswerKeyItem q) =>
        !ListeningQuizRules.IsChoice(q.Kind) || OptionCount(q) > 2;

    /// <summary>The try, cleaned up as it is kept, when it has the shape the question takes; null when it does not answer it.</summary>
    private static ListeningResponseInput? Answered(ListeningAnswerKeyItem q, ListeningResponseInput? response)
    {
        if (response is null) return null;
        switch (q.Kind)
        {
            case ListeningQuizRules.Order:
                var items = q.CorrectOrder?.Count ?? 0;
                var order = response.Order ?? [];
                return items > 0 && order.Count == items && order.Order().SequenceEqual(Enumerable.Range(0, items))
                    ? new ListeningResponseInput(Order: order.ToList())
                    : null;
            case ListeningQuizRules.GapFill:
                var gaps = q.Answers?.Count ?? 0;
                var typed = (response.Texts ?? []).Select(t => t?.Trim() ?? string.Empty).ToList();
                return gaps > 0 && typed.Count == gaps && typed.Any(t => t.Length > 0)
                    ? new ListeningResponseInput(Texts: typed)
                    : null;
            case ListeningQuizRules.Dictation:
                var sentence = response.Texts?.FirstOrDefault()?.Trim() ?? string.Empty;
                return q.Answers is { Count: > 0 } && sentence.Length > 0
                    ? new ListeningResponseInput(Texts: [sentence])
                    : null;
            default:
                return response.Choice is { } c && c >= 0 && c < OptionCount(q)
                    ? new ListeningResponseInput(Choice: c)
                    : null;
        }
    }

    private static bool IsRight(ListeningAnswerKeyItem q, ListeningResponseInput response) => q.Kind switch
    {
        ListeningQuizRules.Order => response.Order!.SequenceEqual(q.CorrectOrder!),
        ListeningQuizRules.GapFill => q.Answers!.Zip(response.Texts!).All(p => ListeningTextAnswers.GapMatches(p.First, p.Second)),
        ListeningQuizRules.Dictation => ListeningTextAnswers.DictationMatches(q.Answers![0], response.Texts![0]),
        _ => response.Choice == q.CorrectIndex
    };

    /// <summary>The same try twice is not a second try: the same option, the same order, or the same words typed.</summary>
    private static bool Same(ListeningResponseInput a, ListeningResponseInput b)
    {
        if (a.Choice is not null || b.Choice is not null) return a.Choice == b.Choice;
        if (a.Order is not null || b.Order is not null)
            return a.Order is not null && b.Order is not null && a.Order.SequenceEqual(b.Order);
        var left = a.Texts ?? [];
        var right = b.Texts ?? [];
        return left.Count == right.Count && left.Zip(right).All(p =>
            ListeningTextAnswers.Tokens(p.First).SequenceEqual(ListeningTextAnswers.Tokens(p.Second)));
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
                           a => a.StudentId == studentId && a.VideoId == request.VideoId, cancellationToken) ||
                       (await _context.HasListeningDictationSchemaAsync(cancellationToken) &&
                        await _context.ListeningDictationAttempts.AnyAsync(
                            a => a.StudentId == studentId && a.VideoId == request.VideoId, cancellationToken));
        if (finished) return;

        var row = await _context.StudentListeningVideos.FirstOrDefaultAsync(
            v => v.StudentId == studentId && v.VideoId == request.VideoId, cancellationToken);
        if (row is null) return;

        _context.StudentListeningVideos.Remove(row);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
