using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion.DailyPlan;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Ai;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion.Snapshot;

/// <summary>
/// Where the signed-in student stands, in one read: the Learning Hub, the overview and the profile all show it, so they cannot disagree
/// (learning-profile plan, slice 4.1). Like the daily-plan endpoint, the first read of a day saves today's plan; like the placement
/// availability endpoint, a placement test whose time ran out is settled. Nothing else is written.
/// </summary>
public sealed record GetLearningSnapshotQuery : IRequest<LearningSnapshotDto>;

public static class LearningSnapshotPolicy
{
    /// <summary>The topics that need review the snapshot lists, highest priority first.</summary>
    public const int MaxReviewTopics = 6;

    /// <summary>How far back study days are read first (the AI context's window); a streak that reaches back further reads more.</summary>
    public const int StreakWindowDays = StudyStreakReader.WindowDays;
}

/// <summary>
/// Opens a database context of its own, in its own DI scope, so the snapshot can run its independent reads at once, each on its own
/// connection (a context serves one query at a time). The owner releases the scope and its connection.
/// </summary>
public sealed class LearningSnapshotContexts(Func<(IApplicationDbContext Db, IAsyncDisposable Owner)> open)
{
    internal (IApplicationDbContext Db, IAsyncDisposable Owner) Open() => open();
}

/// <summary>A topic that needs review, with the numbers a screen can quote and where its review opens.</summary>
/// <param name="SpeakingTimes">Times it was said wrong in the last 30 days.</param>
/// <param name="Answered">Questions answered on it (self-study, the latest placement test, mistake reviews).</param>
/// <param name="Wrong">How many of those were wrong.</param>
/// <param name="Opens">"mistake-review" or "self-study" (<see cref="ReviewTargets"/>).</param>
public sealed record ReviewTopicDto(string Skill, string Code, string NameEn, string NameVi, int SpeakingTimes, int Answered, int Wrong,
    DateTimeOffset? LastAt, string Opens);

/// <param name="Skills">All seven companion skills, in the companion's order, from the skill state the ledger built (NoData when unknown).</param>
/// <param name="WeakestSkill">The skill state's weakest and strongest skill, or null when it does not know.</param>
/// <param name="ReviewTopics">At most <see cref="LearningSnapshotPolicy.MaxReviewTopics"/>; the first is the planner's review.</param>
/// <param name="Recommendations">The same response as <c>GET api/student/self-study/recommendations</c>.</param>
/// <param name="DailyPlan">The same response as <c>GET api/student/self-study/daily-plan</c>.</param>
/// <param name="Placement">The same response as <c>GET api/adaptiveplacement/availability</c>; null when it could not be read.</param>
/// <param name="PlacementEvidence">The evidence of the best placement result, as the AI context gives it; null without one.</param>
/// <param name="SpeakingLevel">The level the next speaking call is held at.</param>
/// <param name="WeeklyActiveDays">The days of this week with practice: 0 = Monday ... 6 = Sunday.</param>
public sealed record LearningSnapshotDto(
    DateTimeOffset GeneratedAt,
    IReadOnlyList<StudentSkillLevelDto> Skills,
    string? WeakestSkill,
    string? StrongestSkill,
    IReadOnlyList<ReviewTopicDto> ReviewTopics,
    StudentRecommendationsDto Recommendations,
    DailyPlanDto DailyPlan,
    AdaptivePlacementAvailability? Placement,
    AdaptivePlacementResult? PlacementEvidence,
    string SpeakingLevel,
    int StreakDays,
    IReadOnlyList<int> WeeklyActiveDays);

/// <summary>
/// Builds the snapshot from the readers the separate endpoints use (<see cref="RecommendationInputReader"/>, <see cref="DailyPlanReader"/>,
/// <see cref="PlacementAvailabilityReader"/>), reading each source once: the planner's read serves the recommendations, the skills, the
/// topics and, when today's plan has to be made, the plan.
/// </summary>
public sealed class GetLearningSnapshotQueryHandler : IRequestHandler<GetLearningSnapshotQuery, LearningSnapshotDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly SelfStudyBankCache? _bankCache;
    private readonly AdaptivePlacementPolicy.RuntimeCooldown? _retakeCooldown;
    private readonly SelfStudyAiPolicy? _aiPolicy;
    private readonly ILogger<GetLearningSnapshotQueryHandler>? _logger;
    private readonly PlacementLiveSetupCache? _setupCache;
    private readonly LearningSnapshotContexts? _contexts;

    public GetLearningSnapshotQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        SelfStudyBankCache? bankCache = null,
        AdaptivePlacementPolicy.RuntimeCooldown? retakeCooldown = null,
        SelfStudyAiPolicy? aiPolicy = null,
        ILogger<GetLearningSnapshotQueryHandler>? logger = null,
        PlacementLiveSetupCache? setupCache = null,
        LearningSnapshotContexts? contexts = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _bankCache = bankCache;
        _retakeCooldown = retakeCooldown;
        _aiPolicy = aiPolicy;
        _logger = logger;
        _setupCache = setupCache;
        _contexts = contexts;
    }

    public async Task<LearningSnapshotDto> Handle(GetLearningSnapshotQuery request, CancellationToken cancellationToken)
    {
        var studentId = await CurrentActorResolver.ActiveStudentIdAsync(_context, _currentUser, cancellationToken);
        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        // Three reads that do not need each other: the planner, today's plan, and the placement with the study days. With contexts of
        // their own (the API) they run at once, each on its own connection, so the snapshot costs about as long as its longest part
        // (the planner, three statements) instead of the sum. Without (a test) they run one after the other on the one context.
        // Today's plan waits for the planner only when it has to be made.
        var plannerTask = RecommendationInputReader.ReadSnapshotAsync(
            _context, studentId, now, RecommendationPolicy.Default, cancellationToken, _bankCache, _retakeCooldown?.RetakeCooldown);
        DailyPlanDto plan;
        ((AdaptivePlacementAvailability? Availability, AdaptivePlacementResult? Evidence) Placement, StudyDays Days) rest;
        if (_contexts is null)
        {
            await plannerTask;
            plan = await PlanAsync(_context, studentId, now, plannerTask, cancellationToken);
            rest = await PlacementAndDaysAsync(_context, studentId, now, cancellationToken);
        }
        else
        {
            var planTask = OnOwnContext(db => PlanAsync(db, studentId, now, plannerTask, cancellationToken));
            var restTask = OnOwnContext(db => PlacementAndDaysAsync(db, studentId, now, cancellationToken));
            // Wait for all three even when one fails, so nothing still uses a context after this request has finished.
            try { await Task.WhenAll(plannerTask, planTask, restTask); }
            catch when (plannerTask.IsFaulted || planTask.IsFaulted || restTask.IsFaulted) { }
            plan = await planTask;
            rest = await restTask;
        }
        var planner = await plannerTask;
        var recommendations = GetStudentRecommendationsQueryHandler.ToDto(planner, now, _aiPolicy?.Enabled == true);
        var ((placement, evidence), (streak, weekly, speakingLevel)) = rest;

        var state = planner.Input.State;
        var skills = state.Skills
            .Select(s => new StudentSkillLevelDto(s.Skill, s.Measured?.Band, s.Measured?.HeldBand, s.Status.ToString(), s.Score, s.Confidence,
                s.Measured?.Source, s.Measured?.At))
            .ToList();
        var topics = RecommendationPlanner.ReviewTopics(planner.Input)
            .Take(LearningSnapshotPolicy.MaxReviewTopics)
            .Select(t => new ReviewTopicDto(t.Skill, t.Topic.Code, t.Topic.NameEn, t.Topic.NameVi, t.Topic.SpeakingTimes, t.Topic.Answered,
                t.Topic.Wrong, t.Topic.LastAt, t.Topic.Opens))
            .ToList();

        return new LearningSnapshotDto(now, skills, state.WeakestSkill, state.StrongestSkill, topics, recommendations, plan, placement,
            evidence, speakingLevel, streak, weekly);
    }

    private sealed record StudyDays(int Streak, IReadOnlyList<int> Weekly, string SpeakingLevel);

    /// <summary>Runs a read on a database context of its own, released when the read is done.</summary>
    private async Task<T> OnOwnContext<T>(Func<IApplicationDbContext, Task<T>> read)
    {
        var (db, owner) = _contexts!.Open();
        await using (owner) return await read(db);
    }

    /// <summary>
    /// Today's plan. Never fatal, as the daily-plan read always was on the screens: when it cannot be read the snapshot says "no plan
    /// yet" and still gives everything else (a failed planner read is not hidden: that one fails the snapshot).
    /// </summary>
    private async Task<DailyPlanDto> PlanAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        Task<RecommendationSnapshot> plannerTask, CancellationToken cancellationToken)
    {
        try
        {
            return await DailyPlanReader.ReadAsync(db, studentId, now, null, _ => plannerTask, cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException && !plannerTask.IsFaulted)
        {
            _logger?.LogWarning(exception, "The learning snapshot could not read today's plan; it shows none.");
            return DailyPlanDto.NotReady(ActivityDayCalculator.DayOf(now), DailyPlanPolicy.Default.DefaultGoalMinutes);
        }
    }

    /// <summary>
    /// The placement standing (it may settle a lapsed test), then the study days and speaking level, on one context. A placement that
    /// cannot be read is left out (null), as the screens did when its own read failed: they say the placement is unavailable and show
    /// the rest.
    /// </summary>
    private async Task<((AdaptivePlacementAvailability?, AdaptivePlacementResult?), StudyDays)> PlacementAndDaysAsync(IApplicationDbContext db,
        long studentId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        (AdaptivePlacementAvailability?, AdaptivePlacementResult?) placement;
        try
        {
            placement = await PlacementAvailabilityReader.ReadAsync(
                db, studentId, _logger, _retakeCooldown?.RetakeCooldown, withEvidence: true, cancellationToken, _setupCache);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            _logger?.LogWarning(exception, "The learning snapshot could not read the placement; it leaves it out.");
            placement = (null, null);
        }
        return (placement, await StudyDaysAsync(db, studentId, now, cancellationToken));
    }

    /// <summary>
    /// The streak and this week's study days, counted the way the AI context counts them, and the speaking level the way the speaking
    /// call sets it (<see cref="SpeakingProgression.LevelAsync"/>): one statement, the speaking bands first so their text column types the
    /// study moments' nulls. A streak that reaches the start of the window reads more days (<see cref="StudyStreakReader.CompleteAsync"/>).
    /// </summary>
    private static async Task<StudyDays> StudyDaysAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var selfStudy = await db.HasSelfStudySchemaAsync(cancellationToken);
        var ledger = await db.HasLearningLedgerSchemaAsync(cancellationToken);
        var dictation = await db.HasListeningDictationSchemaAsync(cancellationToken);
        var moments = GetStudentAiContextQueryHandler.StudyMoments(db, studentId,
            now.AddDays(-LearningSnapshotPolicy.StreakWindowDays), selfStudy, ledger, dictation)
            ?.Select(at => new { At = at, Band = (string?)null });
        var bands = ledger
            ? db.LearningEvidenceLedger.AsNoTracking()
                .Where(e => e.StudentId == studentId && e.Skill == CompanionSkills.Speaking && e.Source == EvidenceSources.SpeakingAssessment
                            && e.Finality == nameof(EvidenceFinality.Final) && e.CefrBand != null)
                .Select(e => new { At = e.OccurredAt, Band = e.CefrBand })
            : null;
        var query = bands is null ? moments : moments is null ? bands : bands.Concat(moments);
        var rows = query is null ? [] : await query.ToListAsync(cancellationToken);

        var days = await StudyStreakReader.CompleteAsync(db, studentId, now, LearningSnapshotPolicy.StreakWindowDays,
            ActivityDayCalculator.ActiveDays(rows.Where(r => r.Band is null).Select(r => r.At)), selfStudy, ledger, dictation, cancellationToken);
        var today = ActivityDayCalculator.DayOf(now);
        return new StudyDays(ActivityDayCalculator.CurrentStreak(days, today), ActivityDayCalculator.ActiveWeekdays(days, today),
            SpeakingProgression.LevelOf(rows.Where(r => r.Band is not null).Select(r => r.Band)));
    }
}
