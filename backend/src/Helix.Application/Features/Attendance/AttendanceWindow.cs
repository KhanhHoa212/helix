namespace Helix.Application.Features.Attendance;

internal static class AttendanceWindow
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public static bool IsOpen(
        DateOnly sessionDate,
        TimeOnly startTime,
        TimeOnly endTime,
        DateTime utcNow)
    {
        var start = ToUtc(sessionDate, startTime);
        var end = ToUtc(sessionDate, endTime);
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));

        return now >= start && now <= end.AddHours(24);
    }

    private static DateTimeOffset ToUtc(DateOnly date, TimeOnly time) =>
        new DateTimeOffset(date.ToDateTime(time), VietnamOffset).ToUniversalTime();
}
