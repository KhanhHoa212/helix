using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion.Recommendations;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>Sent only by the background worker, after a session of this student and skill started or ended.</summary>
/// <param name="QuestionCount">The size of the session that caused the check: running low is two such sessions.</param>
public sealed record CheckSelfStudyAiCommand(long StudentId, string Skill, int QuestionCount = 5) : IRequest<SelfStudyAiDecision>;

public sealed class CheckSelfStudyAiCommandHandler(IApplicationDbContext db, IDateTimeService clock, SelfStudyAiPolicy policy,
    ISelfStudyAiQueue queue, ILogger<CheckSelfStudyAiCommandHandler>? logger = null, SelfStudyBankCache? bankCache = null)
    : IRequestHandler<CheckSelfStudyAiCommand, SelfStudyAiDecision>
{
    public Task<SelfStudyAiDecision> Handle(CheckSelfStudyAiCommand request, CancellationToken cancellationToken) =>
        SelfStudyAiTrigger.CheckAsync(db, SelfStudyAiTrigger.ForSessionsOf(policy, request.QuestionCount), queue, request.StudentId,
            request.Skill, new DateTimeOffset(clock.UtcNow, TimeSpan.Zero), logger, cancellationToken, request.QuestionCount, bankCache);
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
                .Concat(await SelfStudyAiData.ServableDraftsAsync(db, areaIds, cancellationToken)).ToList();
            var seen = await SelfStudyHistory.SeenFamiliesAsync(db, studentId, cancellationToken);
            var weak = SelfStudyHistory.WeakKeys(await SelfStudyHistory.DetailsAsync(db, studentId, now, rules, cancellationToken),
                skill, RecommendationPolicy.Default);
            return await SelfStudyAiScheduler.TryQueueAsync(db, policy, queue, studentId, skill, level,
                SelfStudySelector.UnseenAtLevel(bank, seen, level), SelfStudySelector.UnseenDraftsAtLevel(bank, seen, level), areaIds,
                FocusLabels(bank, weak), now, cancellationToken, questionCount);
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

    /// <summary>The names of the student's weak knowledge points, as the bank spells them.</summary>
    public static List<string> FocusLabels(IEnumerable<BankQuestion> bank, IReadOnlySet<string> weakKeys) =>
        bank.Where(q => q.LabelKey is not null && q.Label is not null && weakKeys.Contains(q.LabelKey))
            .Select(q => q.Label!).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
}
