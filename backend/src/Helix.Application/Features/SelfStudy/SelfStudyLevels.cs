namespace Helix.Application.Features.SelfStudy;

/// <summary>A finished session as the level rule sees it: only the answers that count (approved questions seen for the first time).</summary>
public sealed record PracticedSession(string Level, int Scored, int ScoredCorrect, DateTimeOffset EndedAt);

/// <summary>Which level to practise at. Pure, so it can be tested and never writes the level in the student's profile.</summary>
public static class SelfStudyLevels
{
    /// <summary>
    /// The level of the next session of a skill. It starts at the measured level (or <see cref="SelfStudyPolicy.StartLevel"/>),
    /// moves one level after two sessions in a row that were clearly easy or clearly hard, and never strays more than one level
    /// from where it started. Sessions from before the latest measurement are ignored: a new placement starts practice there again.
    /// </summary>
    /// <param name="newestFirst">The finished sessions of this skill, newest first.</param>
    public static string Practice(string? measured, DateTimeOffset? measuredAt, IEnumerable<PracticedSession> newestFirst,
        SelfStudyPolicy? policy = null)
    {
        var rules = policy ?? SelfStudyPolicy.Default;
        var start = IndexOf(measured) is var index && index >= 0 ? index : IndexOf(rules.StartLevel);
        var recent = newestFirst
            .Where(s => s.Scored >= rules.MinScoredAnswers && (measuredAt is null || s.EndedAt >= measuredAt) && IndexOf(s.Level) >= 0)
            .Take(2).ToList();
        if (recent.Count == 0) return SelfStudyPolicy.Levels[start];

        var current = IndexOf(recent[0].Level);
        var step = 0;
        if (recent.Count == 2 && recent[1].Level == recent[0].Level)
        {
            if (recent.All(s => Share(s) >= rules.LevelUpRatio)) step = 1;
            else if (recent.All(s => Share(s) <= rules.LevelDownRatio)) step = -1;
        }

        var next = Math.Clamp(current + step, start - 1, start + 1);
        return SelfStudyPolicy.Levels[Math.Clamp(next, 0, SelfStudyPolicy.Levels.Count - 1)];
    }

    /// <summary>
    /// How far the next session's level is from the one above, by the same rule as <see cref="Practice"/>: the sessions at that level
    /// still needed at or above the level-up share (one when the last counted session already was one, two otherwise). Null for the
    /// next level when self-study goes no higher: the top of the scale, or one level above where practice started.
    /// </summary>
    public static (string Level, string? NextLevel, int SessionsToNext) Progress(string? measured, DateTimeOffset? measuredAt,
        IEnumerable<PracticedSession> newestFirst, SelfStudyPolicy? policy = null)
    {
        var rules = policy ?? SelfStudyPolicy.Default;
        var sessions = newestFirst.ToList();
        var level = Practice(measured, measuredAt, sessions, rules);
        var start = IndexOf(measured) is var index && index >= 0 ? index : IndexOf(rules.StartLevel);
        var current = IndexOf(level);
        if (current >= Math.Min(start + 1, SelfStudyPolicy.Levels.Count - 1)) return (level, null, 0);

        var last = sessions.FirstOrDefault(s => s.Scored >= rules.MinScoredAnswers && (measuredAt is null || s.EndedAt >= measuredAt) &&
                                                IndexOf(s.Level) >= 0);
        var needed = last is not null && last.Level == level && Share(last) >= rules.LevelUpRatio ? 1 : 2;
        return (level, SelfStudyPolicy.Levels[current + 1], needed);
    }

    /// <summary>The level of a passage: the most common level of its questions, the higher one on a tie. Null without any level.</summary>
    public static string? OfPassage(IEnumerable<string?> questionLevels) =>
        questionLevels.Where(level => IndexOf(level) >= 0)
            .GroupBy(level => level!)
            .OrderByDescending(group => group.Count())
            .ThenByDescending(group => IndexOf(group.Key))
            .Select(group => group.Key)
            .FirstOrDefault();

    /// <summary>The level below, or null at the bottom of the scale.</summary>
    public static string? Lower(string level) => At(IndexOf(level) - 1);

    /// <summary>The level above, or null at the top of the scale.</summary>
    public static string? Higher(string level) => IndexOf(level) < 0 ? null : At(IndexOf(level) + 1);

    public static int IndexOf(string? level)
    {
        for (var i = 0; i < SelfStudyPolicy.Levels.Count; i++)
            if (SelfStudyPolicy.Levels[i] == level) return i;
        return -1;
    }

    private static string? At(int index) => index >= 0 && index < SelfStudyPolicy.Levels.Count ? SelfStudyPolicy.Levels[index] : null;

    private static decimal Share(PracticedSession session) => (decimal)session.ScoredCorrect / session.Scored;
}
