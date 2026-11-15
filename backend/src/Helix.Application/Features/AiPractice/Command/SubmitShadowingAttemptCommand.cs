using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using MediatR;

namespace Helix.Application.Features.AiPractice.Commands.SubmitShadowingAttempt;

/// <summary>
/// Shadowing: the learner repeats one sentence of a YouTube lesson and pronunciation-service scores it
/// against that exact text. No LLM is involved, so a try costs nothing beyond the scoring service.
/// The video's own audio is not available to compare with, so this measures how clearly the sounds
/// were said, not whether the intonation matches the speaker.
/// </summary>
public sealed record SubmitShadowingAttemptCommand(
    string TargetText,
    string? LessonId,
    string? SegmentId,
    int AttemptNumber,
    Stream? AudioStream,
    string? AudioFileName,
    string? AudioContentType,
    long? AudioFileSize) : IRequest<ShadowingAttemptResultDto>;

public static class ShadowingRules
{
    public const int MaxTextLength = 300;
    public const int MaxWords = 30;

    // A line from a video is spoken faster than a drill sentence, so the bar is lower than Fix it's.
    public const int PassOverallScore = 60;
    public const int PassCompletenessScore = 80;

    public static bool Passed(AiPronunciationScoresDto scores) =>
        scores.OverallScore >= PassOverallScore && scores.CompletenessScore >= PassCompletenessScore;
}

public sealed class SubmitShadowingAttemptCommandValidator : AbstractValidator<SubmitShadowingAttemptCommand>
{
    public SubmitShadowingAttemptCommandValidator()
    {
        RuleFor(x => x.TargetText)
            .NotEmpty()
            .MaximumLength(ShadowingRules.MaxTextLength)
            .Must(text => text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= ShadowingRules.MaxWords)
            .WithMessage($"A sentence can have at most {ShadowingRules.MaxWords} words.");
        RuleFor(x => x.LessonId).MaximumLength(100);
        RuleFor(x => x.SegmentId).MaximumLength(100);
        RuleFor(x => x.AttemptNumber).InclusiveBetween(1, 20);
        RuleFor(x => x)
            .Must(x => x.AudioStream is not null && x.AudioFileSize > 0)
            .WithMessage("Please record your voice first.");
        RuleFor(x => x.AudioFileSize)
            .LessThanOrEqualTo(10 * 1024 * 1024)
            .When(x => x.AudioFileSize.HasValue)
            .WithMessage("Audio recording exceeds the 10 MB limit.");
    }
}

public sealed class SubmitShadowingAttemptCommandHandler
    : IRequestHandler<SubmitShadowingAttemptCommand, ShadowingAttemptResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IPronunciationAssessmentService _pronunciation;

    public SubmitShadowingAttemptCommandHandler(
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

    public async Task<ShadowingAttemptResultDto> Handle(
        SubmitShadowingAttemptCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var target = request.TargetText.Trim();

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

        // Same word and sound DTOs as the report and Fix it, so the screens colour words alike.
        var feedback = PronunciationFeedbackMerger.Merge(
            new AiTurnFeedbackDto(Score: 0, GrammarNote: null, CorrectedSentence: target),
            assessment);
        // Merge leaves scores out when no word was aligned (e.g. silence); that scores as 0.
        var scores = feedback.PronunciationScores ?? new AiPronunciationScoresDto(
            0, 0, 0, assessment.SpeechRateSps, assessment.DurationSeconds, target);
        var passed = ShadowingRules.Passed(scores);

        // Scores are kept per lesson sentence; a try without a lesson (a free sentence) is not saved.
        if (!string.IsNullOrWhiteSpace(request.LessonId) && !string.IsNullOrWhiteSpace(request.SegmentId))
        {
            _context.ShadowingAttempts.Add(new ShadowingAttempt
            {
                StudentId = studentId,
                LessonId = request.LessonId.Trim(),
                SegmentId = request.SegmentId.Trim(),
                AttemptNumber = request.AttemptNumber,
                OverallScore = scores.OverallScore,
                CompletenessScore = scores.CompletenessScore,
                Passed = passed,
                CreatedAt = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero)
            });
            await _context.SaveChangesAsync(cancellationToken);
        }

        return new ShadowingAttemptResultDto(target, request.AttemptNumber, passed, feedback.Words ?? [], scores);
    }
}
