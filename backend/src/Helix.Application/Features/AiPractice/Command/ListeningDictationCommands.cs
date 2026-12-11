using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;

/// <summary>
/// Saves a finished dictation. The browser sends back the protected token it got with the sentences; the server opens
/// it and grades the typing word by word itself (<see cref="ListeningDictation.Grade"/>), so the saved score does not
/// depend on what the browser claims.
/// </summary>
public sealed record SubmitListeningDictationCommand(
    string VideoId,
    string? Token,
    IReadOnlyList<ListeningDictationAnswerInput>? Answers) : IRequest<ListeningDictationResultDto>;

public sealed class SubmitListeningDictationCommandValidator : AbstractValidator<SubmitListeningDictationCommand>
{
    /// <summary>A sentence is at most about 22 words: this is room for a long one typed with mistakes.</summary>
    private const int MaxTypedLength = 400;
    private const int MaxAnswers = 20;

    public SubmitListeningDictationCommandValidator()
    {
        RuleFor(x => x.VideoId).NotEmpty().Matches("^[A-Za-z0-9_-]{11}$");
        RuleFor(x => x.Token).NotEmpty().MaximumLength(8000);
        RuleFor(x => x.Answers).Must(a => a is null || a.Count <= MaxAnswers).WithMessage("Too many answers.");
        RuleForEach(x => x.Answers).ChildRules(answer =>
        {
            answer.RuleFor(a => a.Id).NotEmpty().MaximumLength(10);
            answer.RuleFor(a => a.Text).MaximumLength(MaxTypedLength);
            answer.RuleFor(a => a.Replays).InclusiveBetween(0, 100);
        });
    }
}

public sealed class SubmitListeningDictationCommandHandler
    : IRequestHandler<SubmitListeningDictationCommand, ListeningDictationResultDto>
{
    private const string Expired = "This dictation has expired. Start the video again for new sentences.";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IListeningAnswerKeyProtector _keys;

    public SubmitListeningDictationCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IListeningAnswerKeyProtector keys)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _keys = keys;
    }

    public async Task<ListeningDictationResultDto> Handle(
        SubmitListeningDictationCommand request, CancellationToken cancellationToken)
    {
        var studentId = ListeningStudent.Id(_currentUser);
        // A quiz token, or a key for another video or student, is treated like an expired one.
        var key = _keys.Unprotect(request.Token ?? string.Empty);
        if (key is null || key.Mode != ListeningAnswerKey.DictationMode || key.QuizId is null ||
            key.VideoId != request.VideoId || key.StudentId != studentId)
            throw new NotFoundException(Expired);

        // A dictation is saved once: sending it again returns what was saved the first time.
        if (await SavedAsync(studentId, key.QuizId, cancellationToken) is { } saved)
            return await ResultAsync(saved, cancellationToken);

        var typed = (request.Answers ?? [])
            .DistinctBy(a => a.Id, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(a => a.Id, StringComparer.OrdinalIgnoreCase);
        // A sentence left empty is graded as nothing typed: every word of it is missed.
        var sentences = key.Answers.Select(item =>
        {
            typed.TryGetValue(item.QuestionId, out var answer);
            return ListeningDictation.Grade(
                item.QuestionId, item.Answers?.FirstOrDefault() ?? string.Empty,
                answer?.Text, answer?.Replays ?? 0, answer?.HintUsed ?? false);
        }).ToList();

        var attempt = new ListeningDictationAttempt
        {
            StudentId = studentId,
            VideoId = request.VideoId,
            DictationId = key.QuizId,
            CefrLevel = key.CefrLevel,
            TotalSentences = sentences.Count,
            CorrectSentences = sentences.Count(s => s.Correct),
            TotalWords = sentences.Sum(s => s.TotalWords),
            CorrectWords = sentences.Sum(s => s.CorrectWords),
            AnswersJson = JsonSerializer.Serialize(sentences, Json),
            CreatedAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc))
        };
        _context.ListeningDictationAttempts.Add(attempt);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // Two submits of one dictation at the same moment: the unique index kept the other one, so return it.
            var raced = await SavedAsync(studentId, key.QuizId, cancellationToken);
            if (raced is null) throw;
            return await ResultAsync(raced, cancellationToken);
        }

        return await ResultAsync(attempt, cancellationToken, sentences);
    }

    private Task<ListeningDictationAttempt?> SavedAsync(long studentId, string dictationId, CancellationToken cancellationToken) =>
        _context.ListeningDictationAttempts.AsNoTracking()
            .FirstOrDefaultAsync(a => a.StudentId == studentId && a.DictationId == dictationId, cancellationToken);

    /// <summary>The attempt graded sentence by sentence, its mistakes by category, and the best of all the student's dictations of the video.</summary>
    /// <param name="sentences">The graded sentences when they are at hand; otherwise they are read from the attempt.</param>
    private async Task<ListeningDictationResultDto> ResultAsync(
        ListeningDictationAttempt attempt,
        CancellationToken cancellationToken,
        IReadOnlyList<ListeningDictationSentenceResultDto>? sentences = null)
    {
        // The attempt is saved by now, so it is among these.
        var scores = await _context.ListeningDictationAttempts.AsNoTracking()
            .Where(a => a.StudentId == attempt.StudentId && a.VideoId == attempt.VideoId)
            .Select(a => new ListeningScore(a.CorrectWords, a.TotalWords))
            .ToListAsync(cancellationToken);
        var best = ListeningScores.Best(scores) ?? new ListeningScore(attempt.CorrectWords, attempt.TotalWords);

        sentences ??= JsonSerializer.Deserialize<List<ListeningDictationSentenceResultDto>>(attempt.AnswersJson, Json) ?? [];
        return new ListeningDictationResultDto(
            attempt.TotalSentences,
            attempt.CorrectSentences,
            attempt.TotalWords,
            attempt.CorrectWords,
            sentences,
            ListeningDictation.Summarize(sentences),
            best.FirstTryCorrect,
            best.TotalQuestions,
            Math.Max(scores.Count, 1));
    }
}
