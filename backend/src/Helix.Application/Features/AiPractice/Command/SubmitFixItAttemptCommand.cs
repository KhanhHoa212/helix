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

namespace Helix.Application.Features.AiPractice.Commands.SubmitFixItAttempt;

/// <summary>
/// "Fix it" after the report: the learner says the corrected sentence (or the example words of a
/// weak sound) and pronunciation-service scores it against that exact text. Unlike free
/// conversation, the reference is known, so word and phone scores are precise.
/// No LLM is involved.
/// </summary>
public sealed record SubmitFixItAttemptCommand(
    string MistakeId,
    int AttemptNumber,
    Stream? AudioStream,
    string? AudioFileName,
    string? AudioContentType,
    long? AudioFileSize) : IRequest<FixItAttemptResultDto>;

public sealed class SubmitFixItAttemptCommandValidator : AbstractValidator<SubmitFixItAttemptCommand>
{
    public SubmitFixItAttemptCommandValidator()
    {
        RuleFor(x => x.MistakeId).NotEmpty().MaximumLength(64);
        RuleFor(x => x.AttemptNumber).InclusiveBetween(1, FixItRules.MaxAttempts);
        RuleFor(x => x)
            .Must(x => x.AudioStream is not null && x.AudioFileSize > 0)
            .WithMessage("Please record your voice first.");
        RuleFor(x => x.AudioFileSize)
            .LessThanOrEqualTo(10 * 1024 * 1024)
            .When(x => x.AudioFileSize.HasValue)
            .WithMessage("Audio recording exceeds the 10 MB limit.");
    }
}

public static class FixItRules
{
    public const int MaxAttempts = 3;
    public const int PassOverallScore = 70;
    public const int PassCompletenessScore = 90;

    public static bool Passed(AiPronunciationScoresDto scores) =>
        scores.OverallScore >= PassOverallScore && scores.CompletenessScore >= PassCompletenessScore;
}

public sealed class SubmitFixItAttemptCommandHandler
    : IRequestHandler<SubmitFixItAttemptCommand, FixItAttemptResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IPronunciationAssessmentService _pronunciation;

    public SubmitFixItAttemptCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IPronunciationAssessmentService pronunciation)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _pronunciation = pronunciation;
    }

    public async Task<FixItAttemptResultDto> Handle(SubmitFixItAttemptCommand request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var memory = await _context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("Practice item not found.");

        var payload = AiPracticeJson.Memory(memory.LearningMemoryJson);

        var mistake = payload.RecordedMistakes
            .FirstOrDefault(m => string.Equals(m.Id, request.MistakeId, StringComparison.OrdinalIgnoreCase))
            ?? throw new NotFoundException("Practice item not found.");

        var target = MistakeMastery.FixItTarget(mistake);
        if (string.IsNullOrWhiteSpace(target))
            throw new ConflictException("This item has no sentence to practice.");

        using var buffer = new MemoryStream();
        await request.AudioStream!.CopyToAsync(buffer, cancellationToken);

        var assessment = await _pronunciation.AssessAsync(
            buffer.ToArray(),
            request.AudioFileName ?? "speech.webm",
            request.AudioContentType ?? "audio/webm",
            target,
            cancellationToken);

        if (assessment is null)
        {
            throw new ConflictException(
                "Chưa chấm được phát âm lúc này. Bạn thử lại sau ít phút nhé.",
                "PRONUNCIATION_UNAVAILABLE");
        }

        // Reuse the turn merger: it turns GOP words/phones into the same heatmap DTO the report uses.
        var feedback = PronunciationFeedbackMerger.Merge(
            new AiTurnFeedbackDto(Score: 0, GrammarNote: null, CorrectedSentence: target),
            assessment);
        // Merge leaves scores out when GOP aligned no words (e.g. silence); score that as 0.
        var scores = feedback.PronunciationScores ?? new AiPronunciationScoresDto(
            0, 0, 0, assessment.SpeechRateSps, assessment.DurationSeconds, target);
        var passed = FixItRules.Passed(scores);
        var isFinal = passed || request.AttemptNumber >= FixItRules.MaxAttempts;

        // One mastery result per item (its final attempt), so retries inside one drill don't
        // count as several failures.
        if (isFinal)
        {
            var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
            void RecordResult(StudentAiMemory row)
            {
                payload = AiPracticeJson.Memory(row.LearningMemoryJson);
                mistake = payload.RecordedMistakes
                    .FirstOrDefault(m => string.Equals(m.Id, request.MistakeId, StringComparison.OrdinalIgnoreCase))
                    ?? throw new NotFoundException("Practice item not found.");
                if (MistakeMastery.Apply(mistake, passed, now))
                    MistakeMastery.ForgetWeaknesses(payload.ActiveWeaknesses, [mistake.GrammarRuleTag]);

                row.LearningMemoryJson = JsonSerializer.Serialize(payload);
                row.UpdatedAt = now;
            }
            RecordResult(memory);
            await StudentAiMemoryStore.SaveAsync(_context, memory, RecordResult, cancellationToken);
        }

        return new FixItAttemptResultDto(
            mistake.Id,
            target,
            request.AttemptNumber,
            passed,
            isFinal,
            feedback.Words ?? [],
            scores,
            mistake.MasteryStatus);
    }
}
