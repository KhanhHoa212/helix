namespace Helix.Application.Features.SelfStudy;

/// <summary>A finished session as the level rule sees it: only the answers that count (new questions at its level).</summary>
/// <param name="Answers">Right or wrong for each answer that counts, newest first. Left out, the counts stand in for them.</param>
/// <param name="StartedAt">When the session was made, and so when its level and questions were chosen. Left out, the end stands in.</param>
public sealed record PracticedSession(string Level, int Scored, int ScoredCorrect, DateTimeOffset EndedAt,
    IReadOnlyList<bool>? Answers = null, DateTimeOffset? StartedAt = null)
{
    /// <summary>The answers that count, newest first.</summary>
    public IReadOnlyList<bool> CountedAnswers => Answers ??
        [.. Enumerable.Repeat(true, Math.Max(0, ScoredCorrect)), .. Enumerable.Repeat(false, Math.Max(0, Scored - ScoredCorrect))];
}

/// <summary>Where a skill's practice stands.</summary>
/// <param name="Level">The level of the next session.</param>
/// <param name="NextLevel">The level above it, or null when self-study goes no higher for now.</param>
/// <param name="Answered">Answers in the window at <paramref name="Level"/>: the latest run at that level, at most the window size.</param>
/// <param name="Correct">Of them, the right ones.</param>
/// <param name="Sessions">The sessions those answers come from.</param>
/// <param name="Moved">+1 when the latest answers just moved practice up, -1 down, 0 otherwise.</param>
/// <param name="MeasuredLevel">The skill's measured placement level when known, or null when unmeasured.</param>
/// <param name="CappedByPlacement">True when practice sits at the +LevelReach ceiling below C2 and only a new placement can lift it higher.</param>
/// <param name="ReadyForPlacementRetake">True when capped by placement AND the student already met the level-up bar at the ceiling level.</param>
public sealed record LevelStanding(
    string Level,
    string? NextLevel,
    int Answered,
    int Correct,
    int Sessions,
    int Moved,
    string? MeasuredLevel = null,
    bool CappedByPlacement = false,
    bool ReadyForPlacementRetake = false);

/// <summary>Which level to practise at. Pure, so it can be tested and never writes the level in the student's profile.</summary>
public static class SelfStudyLevels
{
    /// <summary>The level of the next session of a skill, by <see cref="Standing"/>.</summary>
    public static string Practice(string? measured, DateTimeOffset? measuredAt, IEnumerable<PracticedSession> newestFirst,
        SelfStudyPolicy? policy = null) => Standing(measured, measuredAt, newestFirst, policy).Level;

    /// <summary>
    /// Practice starts at the measured level (or <see cref="SelfStudyPolicy.StartLevel"/>) and never strays more than
    /// <see cref="SelfStudyPolicy.LevelReach"/> levels from it. It is judged on answers, not sessions, so a short session weighs as little as it says: the latest
    /// <see cref="SelfStudyPolicy.LevelWindow"/> answers that count at the current level, taken from the newest sessions at that
    /// level without crossing an older one at another level (a level change starts the count again). With a full window, at least
    /// <see cref="SelfStudyPolicy.LevelUpCorrect"/> right answers from at least <see cref="SelfStudyPolicy.LevelUpMinSessions"/>
    /// sessions move it up, and at most <see cref="SelfStudyPolicy.LevelDownCorrect"/> move it down. Sessions started before the
    /// latest measurement are ignored, even when they ended after it: their level and questions were chosen before it, so a new
    /// placement starts practice at its level again.
    /// </summary>
    /// <param name="newestFirst">The finished sessions of this skill, newest first.</param>
    public static LevelStanding Standing(string? measured, DateTimeOffset? measuredAt, IEnumerable<PracticedSession> newestFirst,
        SelfStudyPolicy? policy = null)
    {
        var rules = policy ?? SelfStudyPolicy.Default;
        var measuredIndex = IndexOf(measured);
        var start = measuredIndex >= 0 ? measuredIndex : IndexOf(rules.StartLevel);
        var measuredLevel = measuredIndex >= 0 ? SelfStudyPolicy.Levels[measuredIndex] : null;
        var counted = newestFirst
            .Where(s => (measuredAt is null || (s.StartedAt ?? s.EndedAt) >= measuredAt) && IndexOf(s.Level) >= 0 && s.CountedAnswers.Count > 0)
            .ToList();
        var current = counted.Count == 0 ? start : IndexOf(counted[0].Level);

        var window = new List<bool>();
        var sessions = 0;
        foreach (var session in counted)
        {
            if (IndexOf(session.Level) != current || window.Count >= rules.LevelWindow) break;
            window.AddRange(session.CountedAnswers.Take(rules.LevelWindow - window.Count));
            sessions++;
        }
        var correct = window.Count(right => right);

        var step = 0;
        var metUpBar = window.Count >= rules.LevelWindow && correct >= rules.LevelUpCorrect && sessions >= rules.LevelUpMinSessions;
        if (window.Count >= rules.LevelWindow)
        {
            if (metUpBar) step = 1;
            else if (correct <= rules.LevelDownCorrect) step = -1;
        }
        var reach = Math.Max(0, rules.LevelReach);
        var next = Math.Clamp(Math.Clamp(current + step, start - reach, start + reach), 0, SelfStudyPolicy.Levels.Count - 1);
        var moved = Math.Sign(next - current);
        var ceiling = Math.Min(start + reach, SelfStudyPolicy.Levels.Count - 1);
        var cappedByPlacement = next >= ceiling && ceiling < SelfStudyPolicy.Levels.Count - 1;
        var readyForPlacementRetake = cappedByPlacement && moved == 0 && metUpBar;
        // The window belongs to the level it was answered at; a new level starts with an empty one.
        return moved == 0
            ? new(SelfStudyPolicy.Levels[next], next >= ceiling ? null : SelfStudyPolicy.Levels[next + 1], window.Count, correct,
                sessions, 0, measuredLevel, cappedByPlacement, readyForPlacementRetake)
            : new(SelfStudyPolicy.Levels[next], next >= ceiling ? null : SelfStudyPolicy.Levels[next + 1], 0, 0, 0, moved,
                measuredLevel, cappedByPlacement, false);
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

}
