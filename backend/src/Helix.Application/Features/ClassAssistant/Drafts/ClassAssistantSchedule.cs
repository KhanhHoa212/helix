using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// Pure schedule arithmetic for the preview. It does not use ClassSessionPlan.Build, which needs a mentor.
/// </summary>
public static class ClassAssistantSchedule
{
    private static IEnumerable<DateOnly> Dates(DateOnly start, DateOnly end)
    {
        for (var day = start.DayNumber; day <= end.DayNumber; day++)
            yield return DateOnly.FromDayNumber(day);
    }

    public static int CountSessions(DateOnly start, DateOnly end, IEnumerable<(DayOfWeek Day, TimeOnly Start)> slots)
    {
        var perDay = slots.GroupBy(s => s.Day).ToDictionary(g => g.Key, g => g.Count());
        if (perDay.Count == 0 || end < start) return 0;
        var count = 0;
        foreach (var date in Dates(start, end))
            if (perDay.TryGetValue(date.DayOfWeek, out var n)) count += n;
        return count;
    }

    public static (DateOnly Date, TimeOnly Start)? FirstSession(DateOnly start, DateOnly end,
        IEnumerable<(DayOfWeek Day, TimeOnly Start)> slots)
    {
        var list = slots.ToList();
        if (list.Count == 0 || end < start) return null;
        foreach (var date in Dates(start, end))
        {
            var starts = list.Where(s => s.Day == date.DayOfWeek).Select(s => s.Start).ToList();
            if (starts.Count > 0) return (date, starts.Min());
        }
        return null;
    }

    /// <summary>
    /// The sessions a schedule would produce: one per date and matching slot, Upcoming, with no class, mentor or
    /// navigation. Only for conflict checks; never added to a context.
    /// </summary>
    public static List<Session> PlannedSessions(DateOnly start, DateOnly end, IEnumerable<(DayOfWeek Day, TimeOnly Start, TimeOnly End)> slots)
    {
        var list = slots.ToList();
        var sessions = new List<Session>();
        if (list.Count == 0 || end < start) return sessions;
        foreach (var date in Dates(start, end))
            foreach (var slot in list.Where(s => s.Day == date.DayOfWeek).OrderBy(s => s.Start))
                sessions.Add(new Session
                {
                    SessionDate = date, StartTime = slot.Start, EndTime = slot.End, Status = SessionStatus.Upcoming
                });
        return sessions;
    }

    /// <summary>The first <paramref name="max"/> planned sessions in date and time order, for the review card.</summary>
    public static IReadOnlyList<(DateOnly Date, TimeOnly Start, TimeOnly End)> PreviewSessions(
        DateOnly start, DateOnly end, IEnumerable<(DayOfWeek Day, TimeOnly Start, TimeOnly End)> slots, int max)
    {
        var list = slots.ToList();
        var result = new List<(DateOnly, TimeOnly, TimeOnly)>();
        if (list.Count == 0 || end < start) return result;
        foreach (var date in Dates(start, end))
            foreach (var slot in list.Where(s => s.Day == date.DayOfWeek).OrderBy(s => s.Start))
            {
                if (result.Count >= max) return result;
                result.Add((date, slot.Start, slot.End));
            }
        return result;
    }

    public static PartOfDay PartOf(TimeOnly start) =>
        start < new TimeOnly(12, 0) ? PartOfDay.Morning
        : start < new TimeOnly(17, 0) ? PartOfDay.Afternoon
        : PartOfDay.Evening;
}
