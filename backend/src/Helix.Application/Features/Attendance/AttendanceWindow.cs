namespace Helix.Application.Features.Attendance;

internal static class AttendanceWindow
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);
    public static DateTimeOffset EndsAt(DateOnly sessionDate) =>
        new DateTimeOffset(sessionDate.AddDays(1).ToDateTime(TimeOnly.MinValue), VietnamOffset).ToUniversalTime();

    public static bool IsOpen(DateOnly sessionDate, DateTime utcNow)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        var localDate = DateOnly.FromDateTime(now.ToOffset(VietnamOffset).DateTime);
        return localDate == sessionDate;
    }
}
