using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Timetable;

public static class TimetableDefaults
{
    public static async Task<IReadOnlyList<TimetableSlot>> ReadAsync(IApplicationDbContext context, CancellationToken token)
    {
        // Use school-wide coordinator schedules, never a user's filtered calendar week.
        var times = await context.Sessions.AsNoTracking().Where(s => s.Status != SessionStatus.Cancelled)
            .Select(s => new { s.StartTime, s.EndTime }).Distinct().ToListAsync(token);
        var plans = await context.Classes.AsNoTracking()
            .Where(c => c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
            .Select(c => c.ScheduleSlots).ToListAsync(token);
        var periods = times.Select(s => (Start: s.StartTime, End: s.EndTime))
            .Concat(plans.Where(p => p != null).SelectMany(p => p!).Select(s => (Start: s.StartTime, End: s.EndTime)))
            .Where(s => s.End > s.Start && s.Start.Ticks % TimeSpan.TicksPerMinute == 0
                && s.End.Ticks % TimeSpan.TicksPerMinute == 0)
            .GroupBy(s => s.Start).OrderBy(g => g.Key)
            .Select((group, index) => new TimetableSlot(index + 1, group.Key, group.Max(s => s.End))).ToList();
        if (periods.Count > 0) return periods;
        // A fresh school starts with editable daily defaults; nothing is written on GET.
        return Enumerable.Range(0, 8).Select(index =>
            new TimetableSlot(index + 1, new TimeOnly(7 + index * 2, 0), new TimeOnly(9 + index * 2, 0))).ToList();
    }
}
