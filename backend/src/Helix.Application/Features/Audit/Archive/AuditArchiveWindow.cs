using System.Globalization;

namespace Helix.Application.Features.Audit.Archive;

/// <summary>
/// Month math for the audit log archive. Months are calendar months in Vietnam time (fixed UTC+7);
/// a month's end is exclusive, so an instant equal to the end belongs to the next month.
/// </summary>
internal static class AuditArchiveWindow
{
    public const int MinimumHotDays = 30;

    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public static int EffectiveHotDays(int configured) => Math.Max(MinimumHotDays, configured);

    public static (DateTimeOffset Start, DateTimeOffset End) Bounds(int year, int month)
    {
        var start = new DateTimeOffset(year, month, 1, 0, 0, 0, VietnamOffset);
        var end = start.AddMonths(1);
        return (start.ToUniversalTime(), end.ToUniversalTime());
    }

    public static string Period(int year, int month) =>
        string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}");

    public static (int Year, int Month) MonthOf(DateTimeOffset instant)
    {
        var local = instant.ToOffset(VietnamOffset);
        return (local.Year, local.Month);
    }

    public static bool IsEligible(DateTimeOffset periodEnd, DateTimeOffset now, int hotDays) =>
        periodEnd <= now - TimeSpan.FromDays(EffectiveHotDays(hotDays));

    public static string StorageKey(int year, int month) =>
        string.Create(CultureInfo.InvariantCulture, $"uploads/audit-archives/{year:0000}/{FileName(year, month)}");

    public static string FileName(int year, int month) => $"helix-audit-{Period(year, month)}.zip";

    public static string EntryName(int year, int month) => $"helix-audit-{Period(year, month)}.csv";
}
