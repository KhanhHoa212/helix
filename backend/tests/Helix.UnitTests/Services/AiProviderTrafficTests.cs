using System.Net;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

public class AiProviderTrafficTests
{
    private static readonly DateTime Noon = new(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc);

    private sealed class Clock : IDateTimeService
    {
        public DateTime UtcNow { get; set; } = Noon;
    }

    private readonly Clock _clock = new();

    private AiProviderTraffic Traffic(string apiKey = "test-key") =>
        new(Microsoft.Extensions.Options.Options.Create(new GeminiOptions { ApiKey = apiKey }), _clock);

    private static DateTimeOffset At(DateTime utc) => new(utc);

    [Theory]
    [InlineData(HttpStatusCode.OK, null)]
    [InlineData(HttpStatusCode.TooManyRequests, "quota")]
    [InlineData(HttpStatusCode.Unauthorized, "auth")]
    [InlineData(HttpStatusCode.Forbidden, "auth")]
    [InlineData(HttpStatusCode.BadRequest, "rejected")]
    [InlineData(HttpStatusCode.NotFound, "rejected")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "unavailable")]
    [InlineData(HttpStatusCode.InternalServerError, "unavailable")]
    public void KindOf_SortsAnswersByWhatTheAdminMustDo(HttpStatusCode status, string? kind) =>
        Assert.Equal(kind, AiProviderTraffic.KindOf(status));

    [Fact]
    public void ModelOf_TakesOnlyTheModelNeverTheKey()
    {
        var uri = new Uri("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=secret");

        Assert.Equal("gemini-2.5-flash", AiProviderTraffic.ModelOf(uri));
        Assert.Null(AiProviderTraffic.ModelOf(new Uri("https://generativelanguage.googleapis.com/v1beta/files")));
        Assert.Null(AiProviderTraffic.ModelOf(null));
    }

    [Fact]
    public void Configured_FollowsTheApiKey()
    {
        Assert.True(Traffic().Configured);
        Assert.False(Traffic(apiKey: " ").Configured);
    }

    [Fact]
    public void Read_CountsTheLastHourByKindAndModel()
    {
        var traffic = Traffic();
        traffic.Record("gemini-2.5-flash", null, TimeSpan.FromMilliseconds(800));
        traffic.Record("gemini-2.5-flash", null, TimeSpan.FromMilliseconds(1200));
        traffic.Record("gemini-2.5-flash", "quota", TimeSpan.FromMilliseconds(50));
        traffic.Record("gemini-2.5-flash-lite", "unavailable", TimeSpan.FromMilliseconds(70));
        traffic.Record(null, "timeout", TimeSpan.FromSeconds(30));

        var read = traffic.Read(At(Noon));

        Assert.Equal((5, 3), (read.Calls, read.Failures));
        Assert.Equal((1, 0, 0, 1, 1), (read.QuotaLimited, read.AuthFailures, read.Rejected, read.Unavailable, read.Timeouts));
        Assert.Equal(1000, read.AverageMs);
        Assert.Equal(("gemini-2.5-flash", 3, 1), (read.Models[0].Model, read.Models[0].Calls, read.Models[0].Failures));
        Assert.Equal(("gemini-2.5-flash-lite", 1, 1), (read.Models[1].Model, read.Models[1].Calls, read.Models[1].Failures));
        Assert.Equal(("timeout", 3), (read.LastFailureKind, read.ConsecutiveFailures));
        Assert.Equal(At(Noon), read.LastSuccessAt);
    }

    [Fact]
    public void ASuccess_EndsTheRunOfFailures()
    {
        var traffic = Traffic();
        traffic.Record("m", "unavailable", TimeSpan.Zero);
        traffic.Record("m", "unavailable", TimeSpan.Zero);
        traffic.Record("m", null, TimeSpan.Zero);

        Assert.Equal(0, traffic.Read(At(Noon)).ConsecutiveFailures);
    }

    [Fact]
    public void Read_ForgetsCallsOlderThanAnHour_ButKeepsTheTotalsSinceStart()
    {
        var traffic = Traffic();
        traffic.Record("m", "quota", TimeSpan.Zero);
        _clock.UtcNow = Noon.AddMinutes(60);
        traffic.Record("m", null, TimeSpan.FromMilliseconds(400));

        var read = traffic.Read(At(_clock.UtcNow));

        Assert.Equal((1, 0, 0), (read.Calls, read.Failures, read.QuotaLimited));
        Assert.Equal((2, 1), (read.CallsSinceStart, read.FailuresSinceStart));
        Assert.Equal(At(Noon), read.LastFailureAt);
        Assert.Equal(400, read.AverageMs);
    }

    [Fact]
    public async Task Handler_CountsGeminiCallsOnly()
    {
        var traffic = Traffic();
        using var invoker = new HttpMessageInvoker(new AiProviderTrafficHandler(traffic)
        {
            InnerHandler = new Answer(HttpStatusCode.TooManyRequests),
        });

        await invoker.SendAsync(new HttpRequestMessage(HttpMethod.Post,
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"), default);
        await invoker.SendAsync(new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/calendar/v3/users/me"), default);

        var read = traffic.Read(At(Noon));
        Assert.Equal((1, 1), (read.Calls, read.QuotaLimited));
        Assert.Equal("gemini-2.5-flash", Assert.Single(read.Models).Model);
    }

    [Fact]
    public async Task Handler_ACallThatNeverGotAnAnswer_CountsAsTimeoutAndStillThrows()
    {
        var traffic = Traffic();
        using var invoker = new HttpMessageInvoker(new AiProviderTrafficHandler(traffic)
        {
            InnerHandler = new Answer(exception: new HttpRequestException("connection refused")),
        });

        await Assert.ThrowsAsync<HttpRequestException>(() => invoker.SendAsync(new HttpRequestMessage(HttpMethod.Post,
            "https://generativelanguage.googleapis.com/v1beta/models/m:generateContent"), default));

        Assert.Equal(1, traffic.Read(At(Noon)).Timeouts);
    }

    private sealed class Answer(HttpStatusCode status = HttpStatusCode.OK, Exception? exception = null) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            exception is not null ? Task.FromException<HttpResponseMessage>(exception) : Task.FromResult(new HttpResponseMessage(status));
    }
}
