using Helix.Domain.Entities;

namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>Weekly class slots as shown to Hope School: Monday first, then by start time.</summary>
public static class ReportSchedule
{
    public static IReadOnlyList<ReportScheduleSlot> From(IEnumerable<ClassScheduleSlot>? slots) =>
        (slots ?? [])
            .OrderBy(s => ((int)s.DayOfWeek + 6) % 7)
            .ThenBy(s => s.StartTime)
            .Select(s => new ReportScheduleSlot(s.DayOfWeek.ToString(), s.StartTime, s.EndTime))
            .ToList();
}
