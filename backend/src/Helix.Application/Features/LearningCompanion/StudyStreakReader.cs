using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// The days a student studied (<see cref="GetStudentAiContextQueryHandler.StudyMoments"/>), read so the current streak is never cut short
/// by the window: the first read covers a month, and while the streak reaches back to the start of what was read, an older window is read
/// again (four times as long each time, at most <see cref="LongestWindowDays"/>). The overview, the Hub, the AI context and the pond all
/// count their streak from these days.
/// </summary>
public static class StudyStreakReader
{
    /// <summary>How far back study days are read first: this week's days and almost every streak fit in it.</summary>
    public const int WindowDays = 31;

    /// <summary>The furthest back study days are ever read; a longer streak is shown as this long.</summary>
    public const int LongestWindowDays = 3 * 366;

    /// <summary>The study days of the last <see cref="WindowDays"/> days, and further back while the current streak goes on.</summary>
    public static async Task<HashSet<DateOnly>> DaysAsync(IApplicationDbContext db, long studentId, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // Npgsql only writes a UTC DateTimeOffset to a timestamptz column: any other offset fails the query.
        now = now.ToUniversalTime();
        var selfStudy = await db.HasSelfStudySchemaAsync(cancellationToken);
        var ledger = await db.HasLearningLedgerSchemaAsync(cancellationToken);
        var dictation = await db.HasListeningDictationSchemaAsync(cancellationToken);
        var moments = GetStudentAiContextQueryHandler.StudyMoments(db, studentId, now.AddDays(-WindowDays), selfStudy, ledger, dictation);
        var days = moments is null ? [] : ActivityDayCalculator.ActiveDays(await moments.ToListAsync(cancellationToken));
        return await CompleteAsync(db, studentId, now, WindowDays, days, selfStudy, ledger, dictation, cancellationToken);
    }

    /// <summary>
    /// The same for a caller that only knows the current Vietnam day (the pond's readers): read as of that day's last second, since
    /// nothing later has happened yet.
    /// </summary>
    public static Task<HashSet<DateOnly>> DaysAsync(IApplicationDbContext db, long studentId, DateOnly today,
        CancellationToken cancellationToken) =>
        DaysAsync(db, studentId, EndOfDay(today), cancellationToken);

    /// <summary>The last second of a Vietnam day, in UTC.</summary>
    internal static DateTimeOffset EndOfDay(DateOnly day) =>
        new DateTimeOffset(day.ToDateTime(new TimeOnly(23, 59, 59)), TimeSpan.FromHours(7)).ToUniversalTime();

    /// <summary>
    /// Completes study days read over the last <paramref name="windowDays"/> days: while the current streak starts on the first (partly
    /// read) day of the window or the day after it, it may go on before the window, so the days are read again over a longer one.
    /// Returns <paramref name="days"/> itself when the streak ends inside the window, which is one read in all but the longest streaks.
    /// </summary>
    public static async Task<HashSet<DateOnly>> CompleteAsync(IApplicationDbContext db, long studentId, DateTimeOffset now, int windowDays,
        HashSet<DateOnly> days, bool selfStudy, bool ledger, bool listeningDictation, CancellationToken cancellationToken)
    {
        now = now.ToUniversalTime();
        var today = ActivityDayCalculator.DayOf(now);
        while (windowDays < LongestWindowDays && ReachesWindowStart(days, today, now.AddDays(-windowDays)))
        {
            windowDays = Math.Min(windowDays * 4, LongestWindowDays);
            var moments = GetStudentAiContextQueryHandler.StudyMoments(db, studentId, now.AddDays(-windowDays), selfStudy, ledger,
                listeningDictation);
            if (moments is null) break;
            days = ActivityDayCalculator.ActiveDays(await moments.ToListAsync(cancellationToken));
        }
        return days;
    }

    private static bool ReachesWindowStart(IReadOnlySet<DateOnly> days, DateOnly today, DateTimeOffset windowStart) =>
        ActivityDayCalculator.StreakStart(days, today) is { } start && start <= ActivityDayCalculator.DayOf(windowStart).AddDays(1);
}
