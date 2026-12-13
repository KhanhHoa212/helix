using Helix.Application.Features.DolphinPond;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// What counts as a study day and how long a streak is, by Vietnam calendar day (UTC+7). A session at 00:30 in Vietnam
/// belongs to that day, not to the day before it in UTC. Pure, so the Hub and the Overview can never disagree.
/// </summary>
public static class ActivityDayCalculator
{
    /// <summary>
    /// Practice that only the learning ledger remembers, because its sets and drills are not stored anywhere else: a mistake review and a
    /// "Fix it" drill. Every other kind of practice is read from its own table.
    /// </summary>
    public static readonly string[] LedgerStudySources = [EvidenceSources.Workout, EvidenceSources.FixIt];

    /// <summary>Flashcards studied for less active time than this do not make a study day: the lesson was only opened.</summary>
    public const int MinVocabularyActiveSeconds = 60;

    /// <summary>The Vietnam calendar day an instant falls on.</summary>
    public static DateOnly DayOf(DateTimeOffset instant) => PondCatalog.VietnamDate(instant.UtcDateTime);

    /// <summary>The distinct study days of a set of activity instants.</summary>
    public static HashSet<DateOnly> ActiveDays(IEnumerable<DateTimeOffset> activity) =>
        activity.Select(DayOf).ToHashSet();

    /// <summary>
    /// Days in a row, ending today. Today not being over yet does not break the streak: with no activity today it is
    /// counted back from yesterday, so it only ends once a whole day has passed without any.
    /// </summary>
    public static int CurrentStreak(IReadOnlySet<DateOnly> activeDays, DateOnly today)
    {
        var day = activeDays.Contains(today) ? today : today.AddDays(-1);
        var streak = 0;
        while (activeDays.Contains(day))
        {
            streak++;
            day = day.AddDays(-1);
        }
        return streak;
    }

    /// <summary>The first day of the streak <see cref="CurrentStreak"/> counts, or null when there is none.</summary>
    public static DateOnly? StreakStart(IReadOnlySet<DateOnly> activeDays, DateOnly today)
    {
        var streak = CurrentStreak(activeDays, today);
        if (streak == 0) return null;
        var last = activeDays.Contains(today) ? today : today.AddDays(-1);
        return last.AddDays(-(streak - 1));
    }

    /// <summary>The days of the week that contains <paramref name="today"/> with activity: 0 = Monday ... 6 = Sunday.</summary>
    public static List<int> ActiveWeekdays(IReadOnlySet<DateOnly> activeDays, DateOnly today)
    {
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        return Enumerable.Range(0, 7).Where(i => activeDays.Contains(monday.AddDays(i))).ToList();
    }
}
