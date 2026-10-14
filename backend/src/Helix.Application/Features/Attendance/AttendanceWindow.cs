namespace Helix.Application.Features.Attendance;

internal static class AttendanceWindow
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);
    public static DateTimeOffset EndsAt(DateOnly sessionDate) =>
        new DateTimeOffset(sessionDate.AddDays(1).ToDateTime(TimeOnly.MinValue), VietnamOffset).ToUniversalTime();

    public static DateTimeOffset StartsAt(DateOnly sessionDate, TimeOnly startTime) =>
        new DateTimeOffset(sessionDate.ToDateTime(startTime), VietnamOffset).ToUniversalTime();

    public static bool IsOpen(DateOnly sessionDate, TimeOnly startTime, DateTime utcNow)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        return now >= StartsAt(sessionDate, startTime) && now < EndsAt(sessionDate);
    }
}
