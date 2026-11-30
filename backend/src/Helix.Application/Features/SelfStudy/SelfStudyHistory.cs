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
    /// <summary>Every question family the student has been given, with when it was last given.</summary>
    public static async Task<Dictionary<long, DateTimeOffset>> SeenFamiliesAsync(IApplicationDbContext db, long studentId,
        CancellationToken cancellationToken) =>
        await db.SelfStudyItems.AsNoTracking()
            .Where(item => item.Session.StudentId == studentId)
            .Select(item => new { item.FamilyId, At = item.Session.CreatedAt })
            .GroupBy(row => row.FamilyId)
            .Select(group => new { FamilyId = group.Key, At = group.Max(row => row.At) })
            .ToDictionaryAsync(row => row.FamilyId, row => row.At, cancellationToken);

    /// <summary>The open sessions, and the recent finished ones that count for the practice level. One read.</summary>
    public static async Task<SelfStudyOverview> OverviewAsync(IApplicationDbContext db, long studentId,
        DateTimeOffset now, SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var since = now.AddDays(-policy.LevelHistoryDays);
        var minimum = policy.MinScoredAnswers;
        var rows = await db.SelfStudySessions.AsNoTracking()
            .Where(s => s.StudentId == studentId && (s.Status == SelfStudyStatuses.InProgress ||
                        s.Status == SelfStudyStatuses.Completed && s.EndedAt >= since))
            .OrderByDescending(s => s.EndedAt).ThenByDescending(s => s.Id)
            .Select(s => new
            {
                s.Id, s.Skill, s.Status, s.PracticeLevel, s.EndedAt,
                Scored = s.Items.Count(i => i.AnsweredAt != null && !i.IsReview && i.Source == SelfStudySources.Approved),
                ScoredCorrect = s.Items.Count(i => i.IsCorrect == true && !i.IsReview && i.Source == SelfStudySources.Approved),
            })
            .Where(row => row.Status == SelfStudyStatuses.InProgress || row.Scored >= minimum)
            .ToListAsync(cancellationToken);

        return new SelfStudyOverview(
            rows.Where(r => r.Status == SelfStudyStatuses.Completed)
                .ToLookup(r => r.Skill, r => new PracticedSession(r.PracticeLevel, r.Scored, r.ScoredCorrect, r.EndedAt!.Value)),
            rows.Where(r => r.Status == SelfStudyStatuses.InProgress)
                .GroupBy(r => r.Skill).ToDictionary(g => g.Key, g => g.First().Id));
    }

    /// <summary>
    /// How the student did on each knowledge point lately, from approved questions that carry one. Which of them is weak is the
    /// recommendation policy's call (<see cref="WeakKeys"/>).
    /// </summary>
    public static async Task<List<WeakDetail>> DetailsAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        SelfStudyPolicy policy, CancellationToken cancellationToken)
    {
        var since = now.AddDays(-policy.WeakPointDays);
        var rows = await db.SelfStudyItems.AsNoTracking()
            .Where(i => i.Session.StudentId == studentId && i.AnsweredAt >= since &&
                        i.Source == SelfStudySources.Approved && i.DetailLabelKey != null)
            .Select(i => new { i.Session.Skill, i.DetailLabelKey, i.DetailLabel, i.IsCorrect, i.AnsweredAt })
            .ToListAsync(cancellationToken);

        return rows.GroupBy(r => (r.Skill, r.DetailLabelKey))
            .Select(group => new WeakDetail(
                group.Key.Skill,
                group.OrderByDescending(r => r.AnsweredAt).First().DetailLabel!,
                (decimal)group.Count(r => r.IsCorrect == true) / group.Count(),
                group.Count()))
            .OrderBy(detail => detail.Skill, StringComparer.Ordinal).ThenBy(detail => detail.Ratio).ThenBy(detail => detail.Tag, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>The label keys of a skill's weak points, by the same thresholds the recommendations use.</summary>
    public static HashSet<string> WeakKeys(IEnumerable<WeakDetail> details, string skill, RecommendationPolicy policy) =>
        details.Where(d => d.Skill == skill && d.Answers >= policy.MinDetailAnswers && d.Ratio < policy.WeakDetailRatio)
            .Select(d => QuestionCatalog.CatalogDetailLabel.ToKey(d.Tag))
            .ToHashSet(StringComparer.Ordinal);
}
