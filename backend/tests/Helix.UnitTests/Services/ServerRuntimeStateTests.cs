using Helix.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.Services;

public class ServerRuntimeStateTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 3, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Window_CountsErrorsSlowAndRefusedRequests()
    {
        var window = new RequestHealthWindow();
        window.Record("GET api/classes", 200, TimeSpan.FromMilliseconds(80), Noon);
        window.Record("GET api/classes", 200, TimeSpan.FromSeconds(4), Noon);
        window.Record("POST api/auth/login", 429, TimeSpan.FromMilliseconds(5), Noon);
        window.Record("POST api/assignments/{id}/submit", 500, TimeSpan.FromMilliseconds(300), Noon);

        var counts = window.Read(Noon);

        Assert.Equal((4, 1, 1, 1), (counts.Total, counts.ServerErrors, counts.Slow, counts.RateLimited));
        Assert.Equal(RequestHealthWindow.WindowMinutes, counts.WindowMinutes);
        Assert.Equal(Noon, counts.LastServerErrorAt);
        var route = Assert.Single(counts.TopErrorRoutes);
        Assert.Equal(("POST api/assignments/{id}/submit", 1), (route.Route, route.Count));
    }

    [Fact]
    public void Window_DoesNotCountAStreamedAnswerAsSlow()
    {
        var window = new RequestHealthWindow();
        window.Record("POST api/classes/{classId}/assistant/messages/stream", 200, TimeSpan.FromSeconds(40), Noon, streamed: true);
        window.Record("GET api/classes", 200, TimeSpan.FromSeconds(4), Noon);

        var counts = window.Read(Noon);

        Assert.Equal((2, 1), (counts.Total, counts.Slow));
    }

    [Fact]
    public void Window_ForgetsRequestsOlderThanFifteenMinutes_ButKeepsTheErrorTotalSinceStart()
    {
        var window = new RequestHealthWindow();
        window.Record("GET api/a", 500, TimeSpan.Zero, Noon);
        window.Record("GET api/b", 200, TimeSpan.Zero, Noon.AddMinutes(14));

        var inside = window.Read(Noon.AddMinutes(14));
        var later = window.Read(Noon.AddMinutes(15));

        Assert.Equal((2, 1), (inside.Total, inside.ServerErrors));
        Assert.Equal((1, 0), (later.Total, later.ServerErrors));
        Assert.Empty(later.TopErrorRoutes);
        Assert.Equal(1, later.ServerErrorsSinceStart);
        Assert.Equal(Noon, later.LastServerErrorAt);
    }

    [Fact]
    public void Window_ReusesABucketForANewMinuteWithoutCarryingOldCounts()
    {
        var window = new RequestHealthWindow();
        window.Record("GET api/a", 500, TimeSpan.Zero, Noon);
        // Same slot of the ring fifteen minutes later.
        window.Record("GET api/a", 200, TimeSpan.Zero, Noon.AddMinutes(15));

        var counts = window.Read(Noon.AddMinutes(15));

        Assert.Equal((1, 0), (counts.Total, counts.ServerErrors));
    }

    [Fact]
    public void Window_ListsAtMostThreeRoutes_MostErrorsFirst()
    {
        var window = new RequestHealthWindow();
        foreach (var (route, times) in new[] { ("GET api/a", 1), ("GET api/b", 4), ("GET api/c", 2), ("GET api/d", 3) })
            for (var i = 0; i < times; i++)
                window.Record(route, 503, TimeSpan.Zero, Noon.AddMinutes(i));

        var routes = window.Read(Noon.AddMinutes(5)).TopErrorRoutes;

        Assert.Equal(["GET api/b", "GET api/d", "GET api/c"], routes.Select(r => r.Route));
        Assert.Equal([4, 3, 2], routes.Select(r => r.Count));
    }

    [Fact]
    public void Window_ErrorWithoutARoute_IsCountedButNotListed()
    {
        var window = new RequestHealthWindow();
        window.Record(null, 500, TimeSpan.Zero, Noon);

        var counts = window.Read(Noon);

        Assert.Equal(1, counts.ServerErrors);
        Assert.Empty(counts.TopErrorRoutes);
    }

    [Theory]
    [InlineData("1.0.0+9484b18c3797597d5e23bfd1f94bf07e7c96e144", "1.0.0", "9484b18c3797597d5e23bfd1f94bf07e7c96e144")]
    [InlineData("2.1.0", "2.1.0", null)]
    [InlineData("1.0.0+", "1.0.0", null)]
    [InlineData(null, "1.0.0", null)]
    public void BuildVersion_SplitsTheCommitTheSdkAppends(string? informational, string version, string? commit) =>
        Assert.Equal((version, commit), ServerRuntimeState.ParseBuildVersion(informational, "1.0.0"));

    [Fact]
    public void BuildVersion_ReadsTheRealAssembly()
    {
        var (version, _) = ServerRuntimeState.ReadBuildVersion(typeof(ServerRuntimeState).Assembly);

        Assert.False(string.IsNullOrWhiteSpace(version));
        Assert.DoesNotContain("+", version);
    }

    [Theory]
    [InlineData(null, 500L * 1024 * 1024)]
    [InlineData("8192", 8192L * 1024 * 1024)]
    [InlineData("0", null)]
    public void DatabaseSizeLimit_DefaultsToTheFreePlanAndCanBeTurnedOff(string? configured, long? expected)
    {
        var settings = new Dictionary<string, string?>();
        if (configured is not null) settings["SystemMonitoring:DatabaseSizeLimitMb"] = configured;

        var state = Create(settings);

        Assert.Equal(expected, state.DatabaseSizeLimitBytes);
    }

    [Fact]
    public void Pronunciation_WhenScoringIsOff_ReportsNothing()
    {
        var state = Create(new Dictionary<string, string?> { ["PronunciationService:Enabled"] = "false" });

        Assert.Null(state.ReadPronunciation());
    }

    [Fact]
    public void Info_NamesTheEnvironmentAndAStartTimeInThePast()
    {
        var state = Create(new Dictionary<string, string?>());

        Assert.Equal("Staging", state.Info.Environment);
        Assert.True(state.Info.StartedAt <= DateTimeOffset.UtcNow);
        Assert.False(string.IsNullOrWhiteSpace(state.Info.Version));
    }

    private static ServerRuntimeState Create(Dictionary<string, string?> settings)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        var environment = new Mock<IHostEnvironment>();
        environment.SetupGet(e => e.EnvironmentName).Returns("Staging");
        return new ServerRuntimeState(configuration, environment.Object, new ServiceCollection().BuildServiceProvider());
    }
}
