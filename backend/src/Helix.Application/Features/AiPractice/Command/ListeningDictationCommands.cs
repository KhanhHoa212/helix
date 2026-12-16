using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;

/// <summary>
/// Saves a finished dictation. The server builds the video's script again and grades the typing against it word by
/// word (<see cref="ListeningDictation.Grade"/>), so the saved score does not depend on what the browser claims. Every
/// sentence of the script counts: one the browser sent nothing for is all missed. The score also goes to the learning ledger as
/// Listening evidence, in the same save.
/// </summary>
public sealed record SubmitListeningDictationCommand(
    string VideoId,
    string DictationId,
    IReadOnlyList<ListeningDictationAnswerInput>? Answers) : IRequest<ListeningDictationResultDto>;

public sealed class SubmitListeningDictationCommandValidator : AbstractValidator<SubmitListeningDictationCommand>
{
    /// <summary>Room for a long caption sentence typed with mistakes.</summary>
    private const int MaxTypedLength = 600;
    /// <summary>A library video has at most about 130 sentences.</summary>
    private const int MaxAnswers = 400;

    public SubmitListeningDictationCommandValidator()
    {
        RuleFor(x => x.VideoId).NotEmpty().Matches("^[A-Za-z0-9_-]{11}$");
        RuleFor(x => x.DictationId).NotEmpty().Matches("^[A-Za-z0-9-]{1,64}$");
        RuleFor(x => x.Answers).Must(a => a is null || a.Count <= MaxAnswers).WithMessage("Too many answers.");
        RuleForEach(x => x.Answers).ChildRules(answer =>
        {
            answer.RuleFor(a => a.Id).NotEmpty().MaximumLength(20);
            answer.RuleFor(a => a.Text).MaximumLength(MaxTypedLength);
            answer.RuleFor(a => a.Replays).InclusiveBetween(0, 100);
        });
    }
}

public sealed class SubmitListeningDictationCommandHandler
    : IRequestHandler<SubmitListeningDictationCommand, ListeningDictationResultDto>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IApplicationDbContext _context;
    private readonly ISender _sender;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly ILogger<SubmitListeningDictationCommandHandler>? _logger;

    public SubmitListeningDictationCommandHandler(
        IApplicationDbContext context,
        ISender sender,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        ILogger<SubmitListeningDictationCommandHandler>? logger = null)
    {
        _context = context;
        _sender = sender;
        _currentUser = currentUser;
        _clock = clock;
        _logger = logger;
    }

    public async Task<ListeningDictationResultDto> Handle(
        SubmitListeningDictationCommand request, CancellationToken cancellationToken)
    {
        var studentId = ListeningStudent.Id(_currentUser);

        // A dictation is saved once: sending it again returns what was saved the first time.
        if (await SavedAsync(studentId, request.DictationId, cancellationToken) is { } saved)
            return await ResultAsync(saved, cancellationToken);

        var transcript = await ListeningDictation.TranscriptAsync(_sender, request.VideoId, cancellationToken);
        var level = ListeningLevel.For(await _sender.Send(new GetStudentAiContextQuery(), cancellationToken));

        var typed = (request.Answers ?? [])
            .DistinctBy(a => a.Id, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(a => a.Id, StringComparer.OrdinalIgnoreCase);
        var sentences = ListeningDictation.Script(transcript.Sentences).Select(s =>
        {
            typed.TryGetValue(s.Id, out var answer);
            return ListeningDictation.Grade(s.Id, s.Text, answer?.Text, answer?.Replays ?? 0, answer?.HintUsed ?? false);
        }).ToList();

        var attempt = new ListeningDictationAttempt
        {
            StudentId = studentId,
            VideoId = request.VideoId,
            DictationId = request.DictationId,
            CefrLevel = level,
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
            // The attempt and its ledger row are saved together.
            await LearningActivity.RecordAsync(_context, studentId, Evidence(attempt), token => _context.SaveChangesAsync(token),
                attempt.CreatedAt, cancellationToken, _logger);
        }
        catch (DbUpdateException)
        {
            // Two submits of one dictation at the same moment: the unique index kept the other one, so return it.
            var raced = await SavedAsync(studentId, request.DictationId, cancellationToken);
            if (raced is null) throw;
            return await ResultAsync(raced, cancellationToken);
        }

        return await ResultAsync(attempt, cancellationToken, sentences);
    }

    /// <summary>
    /// The dictation's ledger row: Listening, sentences right under the dictation rule over sentences. The student and the dictation id
    /// name it, so the same dictation sent again adds no second row, while a new dictation of the same video is new evidence.
    /// </summary>
    internal static IReadOnlyCollection<LearningEvidenceDraft> Evidence(ListeningDictationAttempt attempt)
    {
        if (attempt.TotalSentences < 1) return [];
        var dictation = "listening-dictation:" + Convert.ToHexStringLower(
            SHA256.HashData(Encoding.UTF8.GetBytes($"{attempt.StudentId}:{attempt.DictationId}")))[..32];
        return
        [
            LearningActivity.Practice(
                attempt.StudentId,
                EvidenceSources.ListeningDictation,
                dictation,
                CompanionSkills.Listening,
                answered: attempt.TotalSentences,
                correct: attempt.CorrectSentences,
                attempt.CreatedAt,
                dictation,
                new
                {
                    videoId = attempt.VideoId,
                    level = attempt.CefrLevel,
                    sentences = attempt.TotalSentences,
                    correctSentences = attempt.CorrectSentences,
                    words = attempt.TotalWords,
                    correctWords = attempt.CorrectWords,
                }),
        ];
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
