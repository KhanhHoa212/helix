using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy;

/// <param name="Practiced">The finished sessions that can move the practice level (enough counted answers), by skill, newest first.</param>
/// <param name="OpenSessions">The unfinished session of each skill that has one.</param>
public sealed record SelfStudyOverview(ILookup<string, PracticedSession> Practiced, IReadOnlyDictionary<string, long> OpenSessions)
{
    public static SelfStudyOverview None { get; } = new(
        Array.Empty<(string Skill, PracticedSession Session)>().ToLookup(x => x.Skill, x => x.Session),
        new Dictionary<string, long>());
}

/// <summary>What a student's earlier sessions say. Every read here needs the self-study tables to exist.</summary>
public static class SelfStudyHistory
{
    /// <summary>
    /// Every question family the student has met, with when it was last given. Met means answered, or waiting in the open session: a
    /// question left unanswered in a session that was closed (ended early or given up) is still new and can be given again.
    /// </summary>
    public static async Task<Dictionary<long, DateTimeOffset>> SeenFamiliesAsync(IApplicationDbContext db, long studentId,
        CancellationToken cancellationToken) =>
        await db.SelfStudyItems.AsNoTracking()
            .Where(item => item.Session.StudentId == studentId &&
                           (item.AnsweredAt != null || item.Session.Status == SelfStudyStatuses.InProgress))
            .Select(item => new { item.FamilyId, At = item.Session.CreatedAt })
            .GroupBy(row => row.FamilyId)
            .Select(group => new { FamilyId = group.Key, At = group.Max(row => row.At) })
            .ToDictionaryAsync(row => row.FamilyId, row => row.At, cancellationToken);

    /// <summary>
    /// Every question family the student has met (as <see cref="SeenFamiliesAsync"/> counts them), with when it was last given, and
    /// the families whose latest answer was wrong. One read; the grouping is done here because a student has at most a few hundred items.
    /// </summary>
    public static async Task<(Dictionary<long, DateTimeOffset> LastSeen, HashSet<long> LastWrong)> SeenAsync(IApplicationDbContext db,
        long studentId, CancellationToken cancellationToken)
    {
        var rows = await db.SelfStudyItems.AsNoTracking()
            .Where(item => item.Session.StudentId == studentId &&
                           (item.AnsweredAt != null || item.Session.Status == SelfStudyStatuses.InProgress))
            .Select(item => new { item.FamilyId, At = item.Session.CreatedAt, item.IsCorrect, item.AnsweredAt })
            .ToListAsync(cancellationToken);
        var lastSeen = rows.GroupBy(r => r.FamilyId).ToDictionary(g => g.Key, g => g.Max(r => r.At));
        var lastWrong = rows.Where(r => r.AnsweredAt is not null).GroupBy(r => r.FamilyId)
            .Where(g => g.OrderByDescending(r => r.AnsweredAt).First().IsCorrect == false)
            .Select(g => g.Key).ToHashSet();
        return (lastSeen, lastWrong);
    }

    /// <summary>
    /// <see cref="SeenAsync"/> and <see cref="DetailsAsync"/> in one read: both come from the same answered items, so a session that
    /// needs the weak points as well as the questions already met does not pay for the table twice.
    /// </summary>
    public static async Task<(Dictionary<long, DateTimeOffset> LastSeen, HashSet<long> LastWrong, List<WeakDetail> Details)> SeenWithDetailsAsync(
        IApplicationDbContext db, long studentId, DateTimeOffset now, SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var since = now.AddDays(-policy.WeakPointDays);
        var rows = await db.SelfStudyItems.AsNoTracking()
            .Where(item => item.Session.StudentId == studentId &&
                           (item.AnsweredAt != null || item.Session.Status == SelfStudyStatuses.InProgress))
            .Select(item => new
            {
                item.FamilyId, At = item.Session.CreatedAt, item.IsCorrect, item.AnsweredAt,
                item.Session.Skill, item.DetailLabelKey, item.DetailLabel, item.Source,
            })
            .ToListAsync(cancellationToken);
        var lastSeen = rows.GroupBy(r => r.FamilyId).ToDictionary(g => g.Key, g => g.Max(r => r.At));
        var lastWrong = rows.Where(r => r.AnsweredAt is not null).GroupBy(r => r.FamilyId)
            .Where(g => g.OrderByDescending(r => r.AnsweredAt).First().IsCorrect == false)
            .Select(g => g.Key).ToHashSet();
        var details = WeakDetails(rows.Where(r => r.AnsweredAt >= since && r.Source == SelfStudySources.Approved && r.DetailLabelKey != null)
            .Select(r => (r.Skill, r.DetailLabelKey, r.DetailLabel, r.IsCorrect, r.AnsweredAt)));
        return (lastSeen, lastWrong, details);
    }

    /// <summary>How the student did on each knowledge point: the grouping of <see cref="DetailsAsync"/>.</summary>
    private static List<WeakDetail> WeakDetails(IEnumerable<(string Skill, string? DetailLabelKey, string? DetailLabel, bool? IsCorrect, DateTimeOffset? AnsweredAt)> rows) =>
        rows.GroupBy(r => (r.Skill, r.DetailLabelKey))
            .Select(group => new WeakDetail(
                group.Key.Skill,
                group.OrderByDescending(r => r.AnsweredAt).First().DetailLabel!,
                (decimal)group.Count(r => r.IsCorrect == true) / group.Count(),
                group.Count()))
            .OrderBy(detail => detail.Skill, StringComparer.Ordinal).ThenBy(detail => detail.Ratio).ThenBy(detail => detail.Tag, StringComparer.Ordinal)
            .ToList();

    /// <summary>The open sessions, and the recent finished ones that count for the practice level. One read.</summary>
    public static async Task<SelfStudyOverview> OverviewAsync(IApplicationDbContext db, long studentId,
        DateTimeOffset now, SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var since = now.AddDays(-policy.LevelHistoryDays);
        var rows = await db.SelfStudySessions.AsNoTracking()
            .Where(s => s.StudentId == studentId && (s.Status == SelfStudyStatuses.InProgress ||
                        s.Status == SelfStudyStatuses.Completed && s.EndedAt >= since))
            .OrderByDescending(s => s.EndedAt).ThenByDescending(s => s.Id)
            .Select(s => new
            {
                s.Id, s.Skill, s.Status, s.PracticeLevel, s.CreatedAt, s.EndedAt,
                // The rule of SelfStudyScoring.Counts, in SQL: approved and gated AI questions alike, at the session's level (read
                // from the question's version, which is sealed), met for the first time.
                Scored = s.Items.Count(i => i.AnsweredAt != null && !i.IsReview &&
                                            db.QuestionContentVersions.Any(v => v.Id == i.QuestionVersionId && v.TargetCefr == s.PracticeLevel)),
                Answers = s.Items
                    .Where(i => i.AnsweredAt != null && !i.IsReview &&
                                db.QuestionContentVersions.Any(v => v.Id == i.QuestionVersionId && v.TargetCefr == s.PracticeLevel))
                    .OrderByDescending(i => i.AnsweredAt).ThenByDescending(i => i.Id)
                    .Select(i => i.IsCorrect == true).ToList(),
                ScoredCorrect = s.Items.Count(i => i.IsCorrect == true && !i.IsReview &&
                                                   db.QuestionContentVersions.Any(v => v.Id == i.QuestionVersionId && v.TargetCefr == s.PracticeLevel)),
            })
            // Every answer that counts feeds the level window, so a session with fewer than the profile's minimum still counts here.
            .Where(row => row.Status == SelfStudyStatuses.InProgress || row.Scored > 0)
            .ToListAsync(cancellationToken);

        return new SelfStudyOverview(
            rows.Where(r => r.Status == SelfStudyStatuses.Completed)
                .ToLookup(r => r.Skill, r => new PracticedSession(r.PracticeLevel, r.Scored, r.ScoredCorrect, r.EndedAt!.Value, r.Answers,
                    r.CreatedAt)),
            rows.Where(r => r.Status == SelfStudyStatuses.InProgress)
                .GroupBy(r => r.Skill).ToDictionary(g => g.Key, g => g.First().Id));
    }

    /// <summary>
    /// How the student did on each knowledge point lately, from approved questions that carry one. Which of them is weak is the
    /// recommendation policy's call (<see cref="WeakKeys"/>).
    /// </summary>
    public static async Task<List<WeakDetail>> DetailsAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        SelfStudyPolicy policy, CancellationToken cancellationToken) =>
        WeakDetailsOf(await DetailAnswersAsync(db, studentId, now, policy, cancellationToken));

    /// <summary>
    /// The answers behind <see cref="DetailsAsync"/>: approved questions that carry a knowledge point, answered in the weak-point window.
    /// The recommendations read them once for both the weak points and the topics (<see cref="LearningCompanion.WeakTopicReader"/>).
    /// </summary>
    public static async Task<List<DetailAnswer>> DetailAnswersAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var since = now.AddDays(-policy.WeakPointDays);
        return await db.SelfStudyItems.AsNoTracking()
            .Where(i => i.Session.StudentId == studentId && i.AnsweredAt >= since &&
                        i.Source == SelfStudySources.Approved && i.DetailLabelKey != null)
            .Select(i => new DetailAnswer(i.Session.Skill, i.DetailLabelKey, i.DetailLabel, i.IsCorrect, i.AnsweredAt))
            .ToListAsync(cancellationToken);
    }

    public static List<WeakDetail> WeakDetailsOf(IEnumerable<DetailAnswer> answers) =>
        WeakDetails(answers.Select(a => (a.Skill, a.DetailLabelKey, a.DetailLabel, a.IsCorrect, a.AnsweredAt)));

    /// <summary>One answer on a knowledge point (see <see cref="DetailAnswersAsync"/>).</summary>
    public sealed record DetailAnswer(string Skill, string? DetailLabelKey, string? DetailLabel, bool? IsCorrect, DateTimeOffset? AnsweredAt);

    /// <summary>Practice starts at the level that was measured, and follows how the recent sessions went.</summary>
    public static async Task<string> PracticeLevelAsync(IApplicationDbContext db, long studentId, string skill, DateTimeOffset now,
        SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var input = await LevelInputAsync(db, studentId, skill, now, policy, cancellationToken);
        return PracticeLevel(input, skill, policy);
    }

    /// <summary>The level of a skill's next session, from what <see cref="LevelInputAsync"/> read.</summary>
    public static string PracticeLevel(LevelInput input, string skill, SelfStudyPolicy policy) =>
        SelfStudyLevels.Practice(input.Measured, input.MeasuredAt, input.Overview.Practiced[skill].ToList(), policy);

    /// <summary>Turns a pure <see cref="LevelStanding"/> into the API progress view.</summary>
    public static SelfStudyLevelProgressDto ToProgressDto(LevelStanding standing, SelfStudyPolicy policy) =>
        new(standing.Level, standing.NextLevel, standing.Answered, standing.Correct, policy.LevelWindow,
            policy.LevelUpCorrect, standing.Sessions, policy.LevelUpMinSessions, standing.Moved,
            standing.MeasuredLevel, standing.CappedByPlacement, standing.ReadyForPlacementRetake);

    /// <summary>Where the next session of a skill stands against the level above. Two reads.</summary>
    public static async Task<SelfStudyLevelProgressDto> LevelProgressAsync(IApplicationDbContext db, long studentId, string skill,
        DateTimeOffset now, SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var input = await LevelInputAsync(db, studentId, skill, now, policy, cancellationToken);
        var standing = SelfStudyLevels.Standing(input.Measured, input.MeasuredAt, input.Overview.Practiced[skill].ToList(), policy);
        return ToProgressDto(standing, policy);
    }

    /// <summary>What a skill's practice level depends on: the measured level, and the sessions (which also say what is open).</summary>
    public sealed record LevelInput(string? Measured, DateTimeOffset? MeasuredAt, SelfStudyOverview Overview);

    /// <summary>The measured level of a skill and the student's sessions. Two reads.</summary>
    public static async Task<LevelInput> LevelInputAsync(
        IApplicationDbContext db, long studentId, string skill, DateTimeOffset now, SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var mastery = await db.StudentAiMemories.AsNoTracking()
            .Where(m => m.StudentId == studentId).Select(m => m.SkillMasteryJson).FirstOrDefaultAsync(cancellationToken);
        var measured = LearningCompanion.LearningStateReader.Read(mastery)?.Of(skill).Measured;
        var sessions = await OverviewAsync(db, studentId, now, policy, cancellationToken);
        return new LevelInput(measured?.Band, measured?.At, sessions);
    }

    /// <summary>The label keys of a skill's weak points, by the same thresholds the recommendations use.</summary>
    public static HashSet<string> WeakKeys(IEnumerable<WeakDetail> details, string skill, RecommendationPolicy policy) =>
        details.Where(d => d.Skill == skill && d.Answers >= policy.MinDetailAnswers && d.Ratio < policy.WeakDetailRatio)
            .Select(d => QuestionCatalog.CatalogDetailLabel.ToKey(d.Tag))
            .ToHashSet(StringComparer.Ordinal);
}
