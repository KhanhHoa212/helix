using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiPractice.Commands.SubmitFixItAttempt;

/// <summary>
/// "Fix it" after the report: the learner says the corrected sentence from memory (the app hides it
/// until the first try) or the example words of a weak sound, and pronunciation-service scores it
/// against that exact text. A sentence is also scored against the old wording to catch a repeated
/// mistake. Only sound drills change mastery. Every finished drill goes to the learning ledger: a sound drill as Pronunciation (pass or
/// fail), a sentence drill as engagement only (it makes a study day and moves no score). No LLM is involved.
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

    /// <summary>
    /// The recording matches the learner's old sentence better than the corrected one by this much
    /// (overall GOP points): they most likely repeated the mistake. In a TTS check (10 typical
    /// Vietnamese-learner errors x 2 voices) this caught 11 of 20 repeated mistakes, the ones that
    /// drop or add a whole word ("to", "some", "doesn't"), with 1 false alarm on 20 correct readings.
    /// It cannot hear a missing -s, -ed or "a", so a spoken sentence drill never masters a grammar mistake.
    /// </summary>
    public const double SaidOriginalMargin = 2.0;
}

public sealed class SubmitFixItAttemptCommandHandler
    : IRequestHandler<SubmitFixItAttemptCommand, FixItAttemptResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IPronunciationAssessmentService _pronunciation;
    private readonly ILogger<SubmitFixItAttemptCommandHandler>? _logger;

    public SubmitFixItAttemptCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IPronunciationAssessmentService pronunciation,
        ILogger<SubmitFixItAttemptCommandHandler>? logger = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _pronunciation = pronunciation;
        _logger = logger;
    }

    public async Task<FixItAttemptResultDto> Handle(SubmitFixItAttemptCommand request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var memory = await _context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("Practice item not found.");

        var payload = AiPracticeJson.Memory(memory.LearningMemoryJson);

        // What the drill showed: a line of a call's report, whose practice goes to its topic's mistake in memory (SessionMistakes), or, from
        // a screen opened before the lines had ids of their own, the memory mistake itself.
        var mistakeId = SessionMistakes.Parse(request.MistakeId)?.MistakeId ?? request.MistakeId;
        var mistake = await PractisedAsync(request.MistakeId, studentId, payload, cancellationToken);

        var target = MistakeMastery.FixItTarget(mistake);
        if (string.IsNullOrWhiteSpace(target))
            throw new ConflictException("This item has no sentence to practice.");

        using var buffer = new MemoryStream();
        await request.AudioStream!.CopyToAsync(buffer, cancellationToken);
        var audio = buffer.ToArray();
        var fileName = request.AudioFileName ?? "speech.webm";
        var contentType = request.AudioContentType ?? "audio/webm";

        // A sentence drill also scores the recording against the learner's old wording, in parallel:
        // whichever fits better tells whether the fix was said (see FixItRules.SaidOriginalMargin).
        var isSound = MistakeMastery.IsSound(mistake);
        var original = mistake.OriginalExcerpt?.Trim();
        var compareOriginal = !isSound && !string.IsNullOrWhiteSpace(original) && !SameWords(original, target);

        var assessmentTask = _pronunciation.AssessAsync(audio, fileName, contentType, target, cancellationToken);
        var originalTask = compareOriginal
            ? _pronunciation.AssessAsync(audio, fileName, contentType, original!, cancellationToken)
            : Task.FromResult<PronunciationAssessmentResult?>(null);
        var assessment = await assessmentTask;
        var originalAssessment = await originalTask;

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
        var saidOriginal = originalAssessment is not null
            && assessment.Words.Count > 0
            && originalAssessment.OverallScore - assessment.OverallScore >= FixItRules.SaidOriginalMargin;
        var passed = FixItRules.Passed(scores) && !saidOriginal;
        var isFinal = passed || request.AttemptNumber >= FixItRules.MaxAttempts;

        // One result per item (its final attempt), so retries inside one drill don't count as several
        // failures. Only a sound drill can prove the fix (GOP measures sounds); a sentence drill is
        // recorded as practice and its grammar is mastered through the quiz workout.
        if (isFinal)
        {
            var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
            void RecordResult(StudentAiMemory row)
            {
                payload = AiPracticeJson.Memory(row.LearningMemoryJson);
                mistake = payload.RecordedMistakes
                    .FirstOrDefault(m => string.Equals(m.Id, mistakeId, StringComparison.OrdinalIgnoreCase))
                    ?? throw new NotFoundException("Practice item not found.");
                if (!isSound)
                    MistakeMastery.RecordPractice(mistake, now);
                else
                    MistakeMastery.Apply(mistake, passed, now);

                row.LearningMemoryJson = JsonSerializer.Serialize(payload);
                row.UpdatedAt = now;
            }
            RecordResult(memory);
            await LearningActivity.RecordAsync(_context, studentId,
                Evidence(studentId, mistake, passed, request.AttemptNumber, scores, now),
                token => StudentAiMemoryStore.SaveAsync(_context, memory, RecordResult, token), now, cancellationToken, _logger);
        }

        return new FixItAttemptResultDto(
            request.MistakeId,
            target,
            request.AttemptNumber,
            passed,
            isFinal,
            feedback.Words ?? [],
            scores,
            mistake.MasteryStatus,
            SaidOriginal: saidOriginal);
    }

    /// <summary>
    /// The drill's ledger row. A sound drill says something about a skill: the pronunciation service measures the sound, so passing is a right
    /// answer for Pronunciation and failing the last attempt a wrong one, tagged with the sound. A sentence drill cannot hear grammar (see
    /// <see cref="FixItRules.SaidOriginalMargin"/>): its row is engagement only, on the mistake's skill, so the practice still makes a study day.
    /// </summary>
    internal static IReadOnlyCollection<LearningEvidenceDraft> Evidence(long studentId, AiRecordedMistakeItem mistake, bool passed,
        int attempts, AiPronunciationScoresDto scores, DateTimeOffset now)
    {
        var isSound = MistakeMastery.IsSound(mistake);
        var phone = isSound ? MinimalPairBank.PhoneFromTag(mistake.GrammarRuleTag) : null;
        var skill = isSound ? CompanionSkills.Pronunciation
            : string.Equals(mistake.MistakeType, "Vocabulary", StringComparison.OrdinalIgnoreCase) ? CompanionSkills.Vocabulary
            : CompanionSkills.Grammar;
        return
        [
            new LearningEvidenceDraft(
                studentId,
                EvidenceSources.FixIt,
                // Each drill is a record of its own: a later drill of the same mistake is new evidence, not a correction of this one.
                $"fixit:{(mistake.Id.Length > 48 ? mistake.Id[..48] : mistake.Id)}:{now.UtcTicks}",
                skill,
                isSound ? EvidenceFinality.Provisional : EvidenceFinality.Engagement,
                isSound ? (passed ? 1m : 0m) : null,
                now,
                $"fixit:{studentId}:{mistake.Id}:{now.UtcTicks}",
                // The sound's topic code from the agreed topic list (D6).
                DetailTag: phone is null ? null : $"sound./{phone}/",
                DetailJson: JsonSerializer.Serialize(new
                {
                    mistakeId = mistake.Id,
                    attempts,
                    passed,
                    overall = scores.OverallScore,
                    completeness = scores.CompletenessScore,
                })),
        ];
    }

    /// <summary>
    /// The item the drill showed. A line of a call's report is read from that call's stored report, so the sentence scored is the one the
    /// student saw, even when a later call has filed its topic again with another sentence. Any other id is a memory mistake's own.
    /// </summary>
    private async Task<AiRecordedMistakeItem> PractisedAsync(string itemId, long studentId, LearningMemoryPayload payload, CancellationToken ct)
    {
        if (SessionMistakes.Parse(itemId) is not { } line)
            return payload.RecordedMistakes
                .FirstOrDefault(m => string.Equals(m.Id, itemId, StringComparison.OrdinalIgnoreCase))
                ?? throw new NotFoundException("Practice item not found.");

        var session = await _context.AiPracticeSessions
            .AsNoTracking()
            .Where(s => s.Id == line.SessionId && s.StudentId == studentId)
            .Select(s => new { s.SummaryFeedbackJson, s.CompletedAt, s.CreatedAt })
            .FirstOrDefaultAsync(ct);
        var summary = AiPracticeJson.Read<GeminiSessionSummaryResult>(session?.SummaryFeedbackJson);
        return summary is null
            ? throw new NotFoundException("Practice item not found.")
            : SessionMistakes.Of(line.SessionId, summary.ExtractedMistakes, payload.RecordedMistakes, session!.CompletedAt ?? session.CreatedAt)
                  .FirstOrDefault(item => string.Equals(item.Id, itemId, StringComparison.OrdinalIgnoreCase))
              ?? throw new NotFoundException("Practice item not found.");
    }

    private static bool SameWords(string a, string b) =>
        Words(a).SequenceEqual(Words(b));

    private static IEnumerable<string> Words(string text) =>
        text.Split((char[])[' ', ',', '.', '!', '?', ';', ':', '"'], StringSplitOptions.RemoveEmptyEntries)
            .Select(w => w.ToLowerInvariant());
}
