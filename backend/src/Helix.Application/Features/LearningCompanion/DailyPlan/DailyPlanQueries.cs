using FluentValidation;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.DailyPlan;

/// <summary>
/// Today's plan: a few short steps fixed when the day's plan is first read, and which of them are done. The first read of a day saves
/// the plan; every other read only looks. Not ready (no plan, nothing saved) until the plan table and the self-study tables exist.
/// </summary>
public sealed record GetDailyPlanQuery : IRequest<DailyPlanDto>;

/// <summary>Chooses the minutes a day (5, 10 or 15). It applies from now on and keeps the steps already in today's plan.</summary>
public sealed record SetDailyGoalCommand(int Minutes) : IRequest<DailyPlanDto>;

public sealed class SetDailyGoalCommandValidator : AbstractValidator<SetDailyGoalCommand>
{
    public SetDailyGoalCommandValidator() =>
        RuleFor(x => x.Minutes).Must(m => DailyPlanPolicy.Goals.Contains(m)).WithMessage("The daily goal must be 5, 10 or 15 minutes.");
}

public sealed class DailyPlanHandler : IRequestHandler<GetDailyPlanQuery, DailyPlanDto>, IRequestHandler<SetDailyGoalCommand, DailyPlanDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly SelfStudyBankCache? _bankCache;
    private readonly AdaptivePlacementPolicy.RuntimeCooldown? _retakeCooldown;

    public DailyPlanHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock,
        SelfStudyBankCache? bankCache = null, AdaptivePlacementPolicy.RuntimeCooldown? retakeCooldown = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _bankCache = bankCache;
        _retakeCooldown = retakeCooldown;
    }

    public Task<DailyPlanDto> Handle(GetDailyPlanQuery request, CancellationToken cancellationToken) => ReadAsync(null, cancellationToken);

    public Task<DailyPlanDto> Handle(SetDailyGoalCommand request, CancellationToken cancellationToken) =>
        ReadAsync(request.Minutes, cancellationToken);

    private async Task<DailyPlanDto> ReadAsync(int? chosenGoal, CancellationToken cancellationToken)
    {
        var studentId = await CurrentActorResolver.ActiveStudentIdAsync(_context, _currentUser, cancellationToken);
        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        return await DailyPlanReader.ReadAsync(_context, studentId, now, chosenGoal,
            token => RecommendationInputReader.ReadSnapshotAsync(
                _context, studentId, now, RecommendationPolicy.Default, token, _bankCache, _retakeCooldown?.RetakeCooldown),
            cancellationToken);
    }
}

/// <summary>
/// Reads today's plan, making and saving it on the first read of a day or when the goal changes. The daily-plan endpoint and the learning
/// snapshot both read it here; the snapshot hands in the planner snapshot it has already read, so the planner runs once.
/// </summary>
internal static class DailyPlanReader
{
    /// <param name="planner">The planner's snapshot, asked for only when the plan has to be made or resized.</param>
    public static async Task<DailyPlanDto> ReadAsync(IApplicationDbContext db, long studentId, DateTimeOffset now, int? chosenGoal,
        Func<CancellationToken, Task<RecommendationSnapshot>> planner, CancellationToken cancellationToken)
    {
        var rules = DailyPlanPolicy.Default;
        var day = ActivityDayCalculator.DayOf(now);

        if (!await db.HasDailyPlanSchemaAsync(cancellationToken))
            return DailyPlanDto.NotReady(day, chosenGoal ?? rules.DefaultGoalMinutes);

        // The newest plan: today's, or an earlier day's that only lends its goal. Tracked, so a change of goal updates it in place.
        var latest = await db.DailyStudyPlans
            .Where(p => p.StudentId == studentId && p.PlanDate <= day)
            .OrderByDescending(p => p.PlanDate)
            .FirstOrDefaultAsync(cancellationToken);
        var goal = chosenGoal ?? latest?.GoalMinutes ?? rules.DefaultGoalMinutes;
        var today = latest?.PlanDate == day ? latest : null;
        var steps = today is null ? null : DailyPlanner.Parse(today.StepsJson);

        // Only a new day, or a new goal, needs the planner; an ordinary read of a plan already made is one statement plus the sets.
        if (today is null || today.GoalMinutes != goal)
        {
            var snapshot = await planner(cancellationToken);
            if (!snapshot.SessionsReady) return DailyPlanDto.NotReady(day, goal);
            var fresh = DailyPlanner.Build(snapshot.Items, snapshot.Input.StudiableSkills, snapshot.Input.CeilingReadySkills, goal, rules);

            if (today is not null)
            {
                // A new goal in the middle of the day: the steps already there stay, and the rest is added or dropped.
                steps = DailyPlanner.Resize(steps!, fresh, goal, rules);
                today.GoalMinutes = goal;
                today.StepsJson = DailyPlanner.Serialize(steps);
                today.UpdatedAt = now;
                await db.SaveChangesAsync(cancellationToken);
            }
            else
            {
                // One INSERT, no transaction and no lock: the unique index allows one plan a day, so a second tab that got there first
                // makes this insert fail and that plan stands. That keeps the first read of a day to a single write.
                db.DailyStudyPlans.Add(new DailyStudyPlan
                {
                    StudentId = studentId, PlanDate = day, GoalMinutes = goal, StepsJson = DailyPlanner.Serialize(fresh),
                    CreatedAt = now, UpdatedAt = now,
                });
                try
                {
                    await db.SaveChangesAsync(cancellationToken);
                    steps = fresh;
                }
                catch (DbUpdateException)
                {
                    var other = await db.DailyStudyPlans.AsNoTracking()
                        .FirstOrDefaultAsync(p => p.StudentId == studentId && p.PlanDate == day, cancellationToken);
                    if (other is null) throw;
                    goal = other.GoalMinutes;
                    steps = DailyPlanner.Parse(other.StepsJson);
                }
            }
        }

        // The start of the Vietnam day, as an instant in UTC: the database accepts no other offset.
        // Read self-study, speaking, and listening completions in one round trip (UNION ALL) to stay within the DB latency budget.
        var dayStart = new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();
        var selfStudySets = db.SelfStudySessions.AsNoTracking()
            .Where(s => s.StudentId == studentId && s.Status == SelfStudyStatuses.Completed && s.EndedAt >= dayStart)
            .Select(s => new
            {
                s.Skill, Topic = (string?)null, Answered = s.Items.Count(i => i.AnsweredAt != null), s.QuestionCount, IsReview = false,
            });
        // A review step that opens the mistake review is paid by today's review of its topic: the topic rows of the reviews
        // (LearningEvidence.IsTopicDetail). This part goes first in the one statement, so its topic column gives the others' nulls
        // their database type.
        var finishedQuery = steps!.Any(s => s.Kind == nameof(RecommendationKind.Review) && s.Target == ReviewTargets.MistakeReview)
                            && await db.HasLearningLedgerSchemaAsync(cancellationToken)
            ? db.LearningEvidenceLedger.AsNoTracking()
                .Where(e => e.StudentId == studentId && e.Source == EvidenceSources.Workout && e.DetailTag != null
                            && e.Finality == nameof(EvidenceFinality.Engagement) && e.OccurredAt >= dayStart)
                .Select(e => new { e.Skill, Topic = e.DetailTag, Answered = 1, QuestionCount = 1, IsReview = true })
                .Concat(selfStudySets)
            : selfStudySets;

        // Speaking and listening are read even when the goal leaves them out of the plan (same statement, no extra round trip): the
        // overview still shows them, and "practised today" must mean a finished call, quiz or dictation, not any activity of the day.
        if (db.AiPracticeSessions is not null)
        {
            finishedQuery = finishedQuery.Concat(
                db.AiPracticeSessions.AsNoTracking()
                    .Where(s => s.StudentId == studentId && s.Status == "Completed" && s.CompletedAt >= dayStart)
                    .Select(_ => new { Skill = CompanionSkills.Speaking, Topic = (string?)null, Answered = 1, QuestionCount = 1, IsReview = false }));
        }

        if (db.ListeningQuizAttempts is not null)
        {
            finishedQuery = finishedQuery.Concat(
                db.ListeningQuizAttempts.AsNoTracking()
                    .Where(a => a.StudentId == studentId && a.CreatedAt >= dayStart && a.TotalQuestions > 0)
                    .Select(_ => new { Skill = CompanionSkills.Listening, Topic = (string?)null, Answered = 1, QuestionCount = 1, IsReview = false }));
        }

        // The video screen a listening step opens offers the quiz or the dictation, so a finished dictation pays the step as well. The
        // table probe is kept for the life of the process once the table is there, so it costs no round trip after the first read.
        if (db.ListeningDictationAttempts is not null && await db.HasListeningDictationSchemaAsync(cancellationToken))
        {
            finishedQuery = finishedQuery.Concat(
                db.ListeningDictationAttempts.AsNoTracking()
                    .Where(a => a.StudentId == studentId && a.CreatedAt >= dayStart && a.TotalSentences > 0)
                    .Select(_ => new { Skill = CompanionSkills.Listening, Topic = (string?)null, Answered = 1, QuestionCount = 1, IsReview = false }));
        }

        var finished = (await finishedQuery.ToListAsync(cancellationToken))
            .Select(x => new FinishedSet(x.Skill, x.Answered, x.QuestionCount, x.IsReview, x.Topic))
            .ToList();

        return DailyPlanner.ToDto(day, goal, steps!, finished);
    }
}
