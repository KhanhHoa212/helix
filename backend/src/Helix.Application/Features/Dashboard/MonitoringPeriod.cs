using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Dashboard.DTOs;

namespace Helix.Application.Features.Dashboard;

internal sealed record MonitoringPeriod(DateOnly From, DateOnly To, DateTimeOffset FromUtc, DateTimeOffset UntilUtc,
    TimeOnly EndLocalTime, DateOnly FirstMonday, int WeekCount, DateTime EvaluatedAtUtc)
{
    public static MonitoringPeriod Resolve(MonitoringScope scope, DateTime utcNow)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        var local = now.ToOffset(TimeSpan.FromHours(7));
        var today = DateOnly.FromDateTime(local.DateTime);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var from = scope.FromDate ?? monday.AddDays(-7 * (scope.Weeks - 1));
        var to = scope.ToDate ?? today;
        if (scope.FromDate.HasValue != scope.ToDate.HasValue || to < from || to > today || to.DayNumber - from.DayNumber > 365)
            throw new ValidationException("Period", "Choose a past or current period of no more than 366 days.", "MONITORING_PERIOD_RANGE");
        var start = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();
        // PostgreSQL stores microseconds: use an exact last microsecond for inclusive existing predicates.
        var until = to == today ? now : new DateTimeOffset(to.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime().AddTicks(-10);
        var firstMonday = from.AddDays(-(((int)from.DayOfWeek + 6) % 7));
        return new(from, to, start, until, TimeOnly.FromDateTime(until.ToOffset(TimeSpan.FromHours(7)).DateTime), firstMonday,
            (to.DayNumber - firstMonday.DayNumber) / 7 + 1, now.UtcDateTime);
    }

    public MonitoringContextDto Context(MonitoringScope scope, string mode = "PeriodLearning") =>
        new(mode, EvaluatedAtUtc, From, To, scope.ProgramId, scope.CourseId, scope.ClassId,
            "Asia/Ho_Chi_Minh", "monitoring-v4", To == DateOnly.FromDateTime(new DateTimeOffset(EvaluatedAtUtc).ToOffset(TimeSpan.FromHours(7)).DateTime))
        { Audience = scope.HopeAudience ? "HopeSchool" : "Coordinator" };
}
