namespace Helix.Application.Features.Sessions;

internal static class SessionJoinWindow
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    // Session date/time fields are Vietnam-local wall-clock values, not UTC timestamps.
    public static DateTime LocalNow(DateTime utcNow) =>
        DateTime.SpecifyKind(utcNow, DateTimeKind.Utc).Add(VietnamOffset);

    public static bool CanJoin(DateOnly date, TimeOnly start, DateTime utcNow)
    {
        var startLocal = date.ToDateTime(start, DateTimeKind.Unspecified);
        var startUtc = new DateTimeOffset(startLocal, VietnamOffset).UtcDateTime;
        var normalizedNow = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc);
        return normalizedNow >= startUtc.AddMinutes(-15);
    }

    public static bool HasEnded(DateOnly date, TimeOnly end, DateTime utcNow)
    {
        var endLocal = date.ToDateTime(end, DateTimeKind.Unspecified);
        var endUtc = new DateTimeOffset(endLocal, VietnamOffset).UtcDateTime;
        return DateTime.SpecifyKind(utcNow, DateTimeKind.Utc) >= endUtc;
    }
}
