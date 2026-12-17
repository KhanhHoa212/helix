using Helix.Application.Features.Audit.Archive;

namespace Helix.UnitTests.Features.Audit.Archive;

public sealed class AuditArchiveWindowTests
{
    private static DateTimeOffset Utc(int y, int m, int d, int h = 0, int min = 0, int s = 0) =>
        new(y, m, d, h, min, s, TimeSpan.Zero);

    [Fact]
    public void Bounds_August2026_ReturnsVietnamMonthInUtc()
    {
        var (start, end) = AuditArchiveWindow.Bounds(2026, 8);

        Assert.Equal(Utc(2026, 7, 31, 17), start);
        Assert.Equal(Utc(2026, 8, 31, 17), end);
        Assert.Equal(TimeSpan.Zero, start.Offset);
        Assert.Equal(TimeSpan.Zero, end.Offset);
    }

    [Fact]
    public void Bounds_December_RollsIntoNextYear()
    {
        var (_, end) = AuditArchiveWindow.Bounds(2026, 12);

        Assert.Equal(Utc(2026, 12, 31, 17), end);
    }

    [Fact]
    public void MonthOf_InstantEqualToMonthEnd_BelongsToNextMonth()
    {
        Assert.Equal((2026, 9), AuditArchiveWindow.MonthOf(Utc(2026, 8, 31, 17)));
        Assert.Equal((2026, 8), AuditArchiveWindow.MonthOf(Utc(2026, 8, 31, 16, 59, 59)));
    }

    [Fact]
    public void IsEligible_September2026_FirstEligibleOn30December()
    {
        var periodEnd = Utc(2026, 9, 30, 17);

        Assert.False(AuditArchiveWindow.IsEligible(periodEnd, Utc(2026, 12, 29, 16, 59), 90));
        Assert.True(AuditArchiveWindow.IsEligible(periodEnd, Utc(2026, 12, 29, 17), 90));
    }

    [Fact]
    public void EffectiveHotDays_BelowMinimum_RaisedTo30()
    {
        Assert.Equal(30, AuditArchiveWindow.EffectiveHotDays(7));
        Assert.Equal(90, AuditArchiveWindow.EffectiveHotDays(90));
    }

    [Fact]
    public void StorageKey_August2026_UsesUploadsPrefix()
    {
        Assert.Equal("uploads/audit-archives/2026/helix-audit-2026-08.zip", AuditArchiveWindow.StorageKey(2026, 8));
        Assert.Equal("2026-08", AuditArchiveWindow.Period(2026, 8));
        Assert.Equal("helix-audit-2026-08.zip", AuditArchiveWindow.FileName(2026, 8));
        Assert.Equal("helix-audit-2026-08.csv", AuditArchiveWindow.EntryName(2026, 8));
    }
}
