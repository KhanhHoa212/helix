namespace Helix.Shared.Extensions;

public static class DateTimeExtensions
{
    public static bool IsInPast(this DateTime dateTime)
        => dateTime < DateTime.UtcNow;

    public static bool IsInFuture(this DateTime dateTime)
        => dateTime > DateTime.UtcNow;

    public static string ToFormattedString(this DateTime dateTime)
        => dateTime.ToString("yyyy-MM-dd HH:mm:ss");
}
