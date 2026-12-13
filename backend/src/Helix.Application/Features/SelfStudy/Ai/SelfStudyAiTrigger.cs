using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>Sent only by the background worker, after a session of this student and skill started or ended, or when the student
/// opened self-study.</summary>
/// <param name="QuestionCount">The size of the session that caused the check: running low is two such sessions. 0 (opening
/// self-study): the size of the student's latest session of the skill.</param>
public sealed record CheckSelfStudyAiCommand(long StudentId, string Skill, int QuestionCount = 5) : IRequest<SelfStudyAiDecision>;

public sealed class CheckSelfStudyAiCommandHandler(IApplicationDbContext db, IDateTimeService clock, SelfStudyAiPolicy policy,
    ISelfStudyAiQueue queue, ILogger<CheckSelfStudyAiCommandHandler>? logger = null, SelfStudyBankCache? bankCache = null)
    : IRequestHandler<CheckSelfStudyAiCommand, SelfStudyAiDecision>
{
    public async Task<SelfStudyAiDecision> Handle(CheckSelfStudyAiCommand request, CancellationToken cancellationToken)
    {
        if (!policy.Enabled) return SelfStudyAiDecision.Disabled;
        var size = request.QuestionCount > 0
            ? request.QuestionCount
            : await LatestSizeAsync(request.StudentId, request.Skill, cancellationToken) ?? SelfStudyPolicy.Default.QuestionsPerSession;
        return await SelfStudyAiTrigger.CheckAsync(db, SelfStudyAiTrigger.ForSessionsOf(policy, size), queue, request.StudentId,
            request.Skill, new DateTimeOffset(clock.UtcNow, TimeSpan.Zero), logger, cancellationToken, size, bankCache);
    }

    /// <summary>The size the student chose last for this skill; practising mistakes is sized by the mistakes and does not say.</summary>
    private async Task<int?> LatestSizeAsync(long studentId, string skill, CancellationToken cancellationToken)
    {
        try
        {
            return await db.SelfStudySessions.AsNoTracking()
                .Where(s => s.StudentId == studentId && s.Skill == skill && s.ReasonCode != SelfStudyReasons.RetryMistakes)
                .OrderByDescending(s => s.Id).Select(s => (int?)s.QuestionCount)
                .FirstOrDefaultAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger?.LogWarning(exception, "Self-study AI could not read the latest {Skill} session size.", skill);
            return null;
        }
    }
}

/// <summary>
/// Asks for more questions for the level the student's next session of a skill will have, when the student is running out. Never
/// throws: nothing on the AI side may fail a student's request.
/// </summary>
public static class SelfStudyAiTrigger
{
    public static async Task<SelfStudyAiDecision> CheckAsync(IApplicationDbContext db, SelfStudyAiPolicy policy, ISelfStudyAiQueue queue,
        long studentId, string skill, DateTimeOffset now, ILogger? logger, CancellationToken cancellationToken, int questionCount = 5,
        SelfStudyBankCache? bankCache = null)
    {
        if (!policy.Enabled) return SelfStudyAiDecision.Disabled;
        if (!SelfStudyAiPolicy.Skills.Contains(skill)) return SelfStudyAiDecision.NotWritten;
        try
        {
            var rules = SelfStudyPolicy.Default;
            var level = await SelfStudyHistory.PracticeLevelAsync(db, studentId, skill, now, rules, cancellationToken);
            if (!policy.Writes(skill, level)) return SelfStudyAiDecision.NotWritten;

            var areaIds = await SelfStudyAiData.AreaIdsAsync(db, skill, cancellationToken);
            // Only counted here, so a bank up to a minute old is fine.
            var bank = (await SelfStudyBankReads.QuestionsAsync(db, bankCache, areaIds, cancellationToken))
                .Concat(await SelfStudyAiData.ServableDraftsAsync(db, areaIds, cancellationToken, bankCache)).ToList();
            var seen = await SelfStudyHistory.SeenFamiliesAsync(db, studentId, cancellationToken);
            var weak = SelfStudyHistory.WeakKeys(await SelfStudyHistory.DetailsAsync(db, studentId, now, rules, cancellationToken),
                skill, RecommendationPolicy.Default);
            var spoken = await SpokenTopicsAsync(db, studentId, skill, cancellationToken);
            return await SelfStudyAiScheduler.TryQueueAsync(db, policy, queue, studentId, skill, level,
                SelfStudySelector.UnseenAtLevel(bank, seen, level), SelfStudySelector.UnseenDraftsAtLevel(bank, seen, level), areaIds,
                FocusLabels(bank, weak, spoken), now, cancellationToken, questionCount);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger?.LogWarning(exception, "Self-study AI could not be asked for more {Skill} questions.", skill);
            return SelfStudyAiDecision.Disabled;
        }
    }

    /// <summary>Hands the check to the worker; a no-op when AI questions are off or the skill is not written for.</summary>
    public static void RequestCheck(SelfStudyAiPolicy? policy, ISelfStudyAiQueue? queue, long studentId, string skill, int questionCount)
    {
        if (policy is { Enabled: true } && queue is not null && SelfStudyAiPolicy.Skills.Contains(skill))
            queue.RequestCheck(studentId, skill, questionCount);
    }

    /// <summary>
    /// The policy with "running low" set to two sessions of this size and the AI buffer to their AI share, never below the
    /// configured numbers.
    /// </summary>
    public static SelfStudyAiPolicy ForSessionsOf(SelfStudyAiPolicy policy, int questionCount)
    {
        var size = Math.Clamp(questionCount, 1, 20);
        return policy with
        {
            UnseenThreshold = Math.Max(policy.UnseenThreshold, 2 * size),
            DraftBuffer = Math.Max(policy.DraftBuffer, 2 * SelfStudyPolicy.Default.AiSlots(size)),
        };
    }

    /// <summary>
    /// What the writer should focus on (slice 3.3): the student's weak knowledge points as the bank spells them, then the general label of
    /// each topic the student keeps saying wrong (<see cref="SpokenTopics"/>). A general label is always offered to the writer
    /// (<see cref="SelfStudyAiGate.OfferedLabels"/>), so a topic the bank has no label for at this level is still written for. Each once.
    /// </summary>
    public static List<string> FocusLabels(IEnumerable<BankQuestion> bank, IReadOnlySet<string> weakKeys, IReadOnlyList<string> spokenTopics) =>
        FocusLabels(bank, weakKeys)
            .Concat(spokenTopics.Select(LearningTopics.GeneralLabelOf).OfType<string>())
            .DistinctBy(QuestionCatalog.CatalogDetailLabel.ToKey, StringComparer.Ordinal)
            .ToList();

    /// <summary>
    /// The skill's topics of the student's open speaking mistakes that a written review can practise, most said first. An "other" topic
    /// names no point to write for, and a sound belongs to the spoken drill.
    /// </summary>
    public static IReadOnlyList<string> SpokenTopics(IEnumerable<AiRecordedMistakeItem> mistakes, string skill) =>
        mistakes.Where(MistakeMastery.NeedsWrittenReview)
            .GroupBy(MistakeTopic.Of, StringComparer.Ordinal)
            .Where(group => LearningTopics.Find(group.Key) is { } topic && topic.Skill == skill && LearningTopics.IsSpecific(topic.Code))
            .OrderByDescending(group => group.Sum(m => Math.Max(1, m.OccurrenceCount)))
            .ThenBy(group => group.Key, StringComparer.Ordinal)
            .Select(group => group.Key)
            .ToList();

    /// <summary>The topics <see cref="SpokenTopics"/> names, read from the student's memory row. Background only: one read.</summary>
    private static async Task<IReadOnlyList<string>> SpokenTopicsAsync(IApplicationDbContext db, long studentId, string skill,
        CancellationToken cancellationToken)
    {
        var json = await db.StudentAiMemories.AsNoTracking()
            .Where(m => m.StudentId == studentId)
            .Select(m => m.LearningMemoryJson)
            .FirstOrDefaultAsync(cancellationToken);
        return SpokenTopics(AiPracticeJson.Memory(json).RecordedMistakes, skill);
    }

    /// <summary>The names of the student's weak knowledge points, as the bank spells them.</summary>
    public static List<string> FocusLabels(IEnumerable<BankQuestion> bank, IReadOnlySet<string> weakKeys) =>
        bank.Where(q => q.LabelKey is not null && q.Label is not null && weakKeys.Contains(q.LabelKey))
            .Select(q => q.Label!).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
}
