using Helix.API.Extensions;
using Helix.Application.Features.Maintenance;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.API;

public class MaintenanceSettingsTests
{
    private static MaintenanceSettings Read(params (string Key, string Value)[] values) =>
        MaintenanceSettings.Read(new ConfigurationBuilder()
            .AddInMemoryCollection(values.ToDictionary(v => v.Key, v => (string?)v.Value))
            .Build());

    [Fact]
    public void Read_NoSection_IsDisabled()
    {
        var settings = Read();

        Assert.False(settings.Enabled);
        Assert.Null(settings.Message);
        Assert.Null(settings.EndsAt);
        Assert.False(settings.EndsAtInvalid);
    }

    [Fact]
    public void Read_MessageIsTrimmedAndCapped()
    {
        Assert.Equal("Nâng cấp", Read(("Maintenance:Message", "  Nâng cấp  ")).Message);
        Assert.Equal(MaintenanceSettings.MaxMessageLength, Read(("Maintenance:Message", new string('a', 600))).Message!.Length);
        Assert.Equal(500, MaintenanceSettings.MaxMessageLength);
        Assert.Null(Read(("Maintenance:Message", "   ")).Message);
    }

    [Fact]
    public void Read_EndsAtWithOffset_IsUtc()
    {
        var settings = Read(("Maintenance:EndsAt", "2026-12-20T10:00:00+07:00"));

        Assert.Equal(new DateTimeOffset(2026, 12, 20, 3, 0, 0, TimeSpan.Zero), settings.EndsAt);
    }

    [Fact]
    public void Read_EndsAtWithoutOffset_IsTreatedAsUtc()
    {
        var settings = Read(("Maintenance:EndsAt", "2026-12-20T03:00:00"));

        Assert.Equal(new DateTimeOffset(2026, 12, 20, 3, 0, 0, TimeSpan.Zero), settings.EndsAt);
    }

    [Fact]
    public void Read_EndsAtInvalid_IsIgnoredAndFlagged()
    {
        var settings = Read(("Maintenance:EndsAt", "tomorrow"));

        Assert.Null(settings.EndsAt);
        Assert.True(settings.EndsAtInvalid);
    }

    [Theory]
    [InlineData(null, 300)]
    [InlineData(600, 600)]
    [InlineData(-3600, 60)]
    [InlineData(10800, 3600)]
    public void RetryAfterSeconds_ClampsToRange(int? secondsAhead, int expected)
    {
        var now = new DateTimeOffset(2026, 12, 20, 0, 0, 0, TimeSpan.Zero);
        var settings = new MaintenanceSettings(true, null, secondsAhead is null ? null : now.AddSeconds(secondsAhead.Value), false);

        Assert.Equal(expected, settings.RetryAfterSeconds(now));
    }

    [Fact]
    public void Render_EncodesMessage()
    {
        var settings = new MaintenanceSettings(true, "<script>alert(1)</script>", null, false);

        var html = MaintenancePage.Render("<main><!--helix:maintenance-details--></main>", settings);

        Assert.Contains("&lt;script&gt;", html);
        Assert.DoesNotContain("<script>", html);
        Assert.DoesNotContain("data-ends-at", html);
    }

    [Fact]
    public void Render_EndsAt_ShowsVietnamTimeInBothLanguages()
    {
        var settings = new MaintenanceSettings(true, null, new DateTimeOffset(2026, 12, 20, 3, 0, 0, TimeSpan.Zero), false);

        var html = MaintenancePage.Render("<main><!--helix:maintenance-details--></main>", settings);

        Assert.Contains("10:00, 20/12/2026", html);
        Assert.Contains("giờ Việt Nam", html);
        Assert.Contains("Vietnam time", html);
        Assert.Contains("class=\"maintenance-eta\" lang=\"vi\"", html);
        Assert.Contains("class=\"maintenance-eta\" lang=\"en\"", html);
        Assert.Contains("<p class=\"maintenance-remaining\" data-ends-at=\"2026-12-20T03:00:00Z\" hidden></p>", html);
    }

    [Fact]
    public void Render_NoDetails_RemovesToken()
    {
        var html = MaintenancePage.Render("<main><!--helix:maintenance-details--></main>", new MaintenanceSettings(true, null, null, false));

        Assert.DoesNotContain(MaintenancePage.DetailsToken, html);
        Assert.DoesNotContain("data-ends-at", html);
    }

    [Fact]
    public void Render_NullTemplate_UsesBuiltInPage()
    {
        var html = MaintenancePage.Render(null, new MaintenanceSettings(true, null, null, false));

        Assert.Contains("HELIX", html);
        Assert.Contains("bảo trì", html);
    }

    private static readonly DateTimeOffset Now = new(2026, 12, 20, 0, 0, 0, TimeSpan.Zero);

    private static UpcomingMaintenanceDto Window(TimeSpan startsIn, TimeSpan length, string? message = "Planned") =>
        new(Now.UtcDateTime + startsIn, Now.UtcDateTime + startsIn + length, message);

    private static readonly MaintenanceSettings On = new(true, null, null, false);

    [Fact]
    public void Merge_NoWindow_ReturnsAppSettings()
    {
        Assert.Equal(On, MaintenanceSettings.Merge(On, null, Now));
    }

    [Fact]
    public void Merge_CurrentWindow_FillsMessageAndEndsAt()
    {
        var window = Window(TimeSpan.FromHours(-1), TimeSpan.FromHours(3));

        var merged = MaintenanceSettings.Merge(On, window, Now);

        Assert.Equal("Planned", merged.Message);
        Assert.Equal(new DateTimeOffset(window.EndsAt, TimeSpan.Zero), merged.EndsAt);
        Assert.True(merged.Enabled);
    }

    [Fact]
    public void Merge_AppSettingsMessage_WinsButWindowEndsAtFills()
    {
        var window = Window(TimeSpan.FromHours(-1), TimeSpan.FromHours(3));

        var merged = MaintenanceSettings.Merge(On with { Message = "From Azure" }, window, Now);

        Assert.Equal("From Azure", merged.Message);
        Assert.Equal(new DateTimeOffset(window.EndsAt, TimeSpan.Zero), merged.EndsAt);
    }

    [Fact]
    public void Merge_AppSettingsEndsAt_Wins()
    {
        var azureEnd = Now.AddHours(10);
        var window = Window(TimeSpan.FromHours(-1), TimeSpan.FromHours(3));

        var merged = MaintenanceSettings.Merge(On with { EndsAt = azureEnd }, window, Now);

        Assert.Equal(azureEnd, merged.EndsAt);
        Assert.Equal("Planned", merged.Message);
    }

    [Fact]
    public void Merge_WindowStartsMoreThan24HoursLater_Ignored()
    {
        var window = Window(TimeSpan.FromHours(24) + TimeSpan.FromMinutes(1), TimeSpan.FromHours(2));

        Assert.Equal(On, MaintenanceSettings.Merge(On, window, Now));
    }

    [Fact]
    public void Merge_WindowEndedMoreThanSixHoursAgo_Ignored()
    {
        var window = Window(TimeSpan.FromHours(-10), TimeSpan.FromHours(3) - TimeSpan.FromMinutes(1));

        Assert.Equal(On, MaintenanceSettings.Merge(On, window, Now));
    }

    [Fact]
    public async Task ResolveSettings_ReaderThrows_ReturnsAppSettings()
    {
        var logger = new Mock<ILogger>();

        var result = MaintenanceModeExtensions.ResolveSettings(
            On, _ => throw new InvalidOperationException("db down"), Now, TimeSpan.FromSeconds(5), logger.Object);

        Assert.Equal(On, result);
        logger.Verify(l => l.Log(LogLevel.Warning, It.IsAny<EventId>(), It.IsAny<It.IsAnyType>(),
            It.IsAny<Exception?>(), It.IsAny<Func<It.IsAnyType, Exception?, string>>()), Times.Once);
        await Task.CompletedTask;
    }

    [Fact]
    public void ResolveSettings_ReaderTooSlow_ReturnsAppSettings()
    {
        var result = MaintenanceModeExtensions.ResolveSettings(
            On,
            async ct => { await Task.Delay(Timeout.Infinite, ct); return null; },
            Now, TimeSpan.FromMilliseconds(50), NullLogger.Instance);

        Assert.Equal(On, result);
    }

    [Fact]
    public void ResolveSettings_ReaderReturnsWindow_Merges()
    {
        var window = Window(TimeSpan.FromHours(-1), TimeSpan.FromHours(3));

        var result = MaintenanceModeExtensions.ResolveSettings(
            On, _ => Task.FromResult<UpcomingMaintenanceDto?>(window), Now, TimeSpan.FromSeconds(5), NullLogger.Instance);

        Assert.Equal("Planned", result.Message);
        Assert.NotNull(result.EndsAt);
    }
}
