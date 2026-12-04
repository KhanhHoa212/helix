using System.Net;
using System.Text;
using Helix.Application.Contracts.Services;
using Helix.Domain.Common;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Moq;

namespace Helix.UnitTests.Services.AiUsage;

public class AiUsageHttpHandlerTests
{
    private const string GenerateUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
    private const string StreamUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse";

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }

    private sealed class GuardStream : MemoryStream
    {
        public bool WasRead { get; private set; }
        public override int Read(byte[] buffer, int offset, int count) { WasRead = true; return base.Read(buffer, offset, count); }
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            WasRead = true;
            return base.ReadAsync(buffer, cancellationToken);
        }
    }

    private sealed class ListLogger : ILogger<AiUsageHttpHandler>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Entries.Add((logLevel, formatter(state, exception)));
    }

    private static HttpClient Client(AiUsageTestKit kit, Func<HttpRequestMessage, HttpResponseMessage> respond,
        AiFeature? defaultFeature, bool readGeminiUsage, ListLogger? logger = null)
    {
        var user = new Mock<ICurrentUserService>();
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(AiUsageTestKit.FixedNow);
        var handler = new AiUsageHttpHandler(defaultFeature, readGeminiUsage, kit.Queue, user.Object, clock.Object,
            logger ?? new ListLogger())
        { InnerHandler = new StubHandler(respond) };
        return new HttpClient(handler);
    }

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    [Fact]
    public async Task Send_GenerateContentSuccess_RecordsModelAndTokens()
    {
        var kit = new AiUsageTestKit();
        const string body = """{"candidates":[],"usageMetadata":{"promptTokenCount":120,"candidatesTokenCount":30,"thoughtsTokenCount":7}}""";
        var client = Client(kit, _ => Json(body), AiFeature.CatalogReview, readGeminiUsage: true);
        string read;
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            var response = await client.PostAsync(GenerateUrl, new StringContent("{}"));
            read = await response.Content.ReadAsStringAsync();
            scope.Succeeded();
        }

        Assert.Equal(body, read);
        var e = kit.Single();
        Assert.Equal("gemini-2.5-flash", e.Model);
        Assert.Equal(1, e.Requests);
        Assert.Equal(120, e.InputTokens);
        Assert.Equal(30, e.OutputTokens);
        Assert.Equal(7, e.ThinkingTokens);
    }

    [Fact]
    public async Task Send_GenerateContentBodyNotJson_IgnoresTokensAndKeepsBody()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => Json("not json"), AiFeature.CatalogReview, true);
        string read;
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            read = await (await client.PostAsync(GenerateUrl, new StringContent("{}"))).Content.ReadAsStringAsync();
            scope.Succeeded();
        }

        Assert.Equal("not json", read);
        var e = kit.Single();
        Assert.Null(e.InputTokens);
        Assert.Equal(AiUsageOutcome.Succeeded, e.Outcome);
    }

    [Fact]
    public async Task Send_MalformedUsageMetadata_DoesNotThrowAndHasNoTokens()
    {
        var kit = new AiUsageTestKit();
        var logger = new ListLogger();
        var client = Client(kit, _ => Json("""{"usageMetadata":"oops"}"""), AiFeature.CatalogReview, true, logger);
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            var response = await client.PostAsync(GenerateUrl, new StringContent("{}"));
            Assert.Equal("""{"usageMetadata":"oops"}""", await response.Content.ReadAsStringAsync());
            scope.Succeeded();
        }

        Assert.Null(kit.Single().InputTokens);
    }

    [Fact]
    public async Task Send_UnreadableBody_LogsOnlyTheExceptionTypeAtDebug()
    {
        var kit = new AiUsageTestKit();
        var logger = new ListLogger();
        var client = Client(kit, _ => Json("""{"secret":"do-not-log"} {"""), AiFeature.CatalogReview, true, logger);
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            await client.PostAsync(GenerateUrl, new StringContent("{}"));
            scope.Succeeded();
        }

        var entry = Assert.Single(logger.Entries, e => e.Level == LogLevel.Debug);
        Assert.Contains("Json", entry.Message);
        Assert.DoesNotContain("do-not-log", entry.Message);
    }

    private sealed class CancelingContent : HttpContent
    {
        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) =>
            throw new OperationCanceledException();

        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context, CancellationToken cancellationToken) =>
            throw new OperationCanceledException(cancellationToken);

        protected override bool TryComputeLength(out long length)
        {
            length = 0;
            return false;
        }
    }

    [Fact]
    public async Task Send_CancelledWhileReadingTokens_PropagatesCancellation()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var client = Client(kit, _ =>
        {
            cts.Cancel();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new CancelingContent() };
        }, AiFeature.CatalogReview, true);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
        {
            using var scope = kit.Tracker.Begin(AiFeature.CatalogReview, cts.Token);
            await client.PostAsync(GenerateUrl, new StringContent("{}"), cts.Token);
        });
    }

    [Fact]
    public async Task Send_StreamGenerateContent_DoesNotBufferOrReadTokens()
    {
        var kit = new AiUsageTestKit();
        var stream = new GuardStream();
        stream.Write(Encoding.UTF8.GetBytes("data: {\"usageMetadata\":{\"promptTokenCount\":5}}"));
        stream.Position = 0;
        var client = Client(kit, _ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(stream) },
            AiFeature.PracticeConversation, true);
        using (var scope = kit.Tracker.Begin(AiFeature.PracticeConversation, CancellationToken.None))
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, StreamUrl) { Content = new StringContent("{}") };
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            Assert.False(stream.WasRead);
            scope.Succeeded();
        }

        var e = kit.Single();
        Assert.Equal(1, e.Requests);
        Assert.Null(e.InputTokens);
        Assert.Equal("gemini-2.5-flash", e.Model);
    }

    [Fact]
    public async Task Send_429PerDay_RecordsDailyQuota()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => Json("""{"error":{"details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProject"}]}]}}""",
            HttpStatusCode.TooManyRequests), AiFeature.CatalogReview, true);
        string body;
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            var response = await client.PostAsync(GenerateUrl, new StringContent("{}"));
            body = await response.Content.ReadAsStringAsync();
            scope.Failed();
        }

        Assert.Contains("PerDay", body); // the service can still read the error body
        Assert.Equal(AiUsageErrorCodes.QuotaExhausted, kit.Single().ErrorCode);
    }

    [Fact]
    public async Task Send_429WithoutPerDay_RecordsRateLimited()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => Json("""{"error":{"message":"slow down"}}""", HttpStatusCode.TooManyRequests),
            AiFeature.CatalogReview, true);
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            await client.PostAsync(GenerateUrl, new StringContent("{}"));
            scope.Failed();
        }

        Assert.Equal(AiUsageErrorCodes.RateLimited, kit.Single().ErrorCode);
    }

    [Fact]
    public async Task Send_InnerThrowsHttpRequestException_RecordsNetworkAndRethrows()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => throw new HttpRequestException("down"), AiFeature.CatalogReview, true);
        using (var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None))
        {
            await Assert.ThrowsAsync<HttpRequestException>(() => client.PostAsync(GenerateUrl, new StringContent("{}")));
            scope.Failed();
        }

        var e = kit.Single();
        Assert.Equal(1, e.Requests);
        Assert.Equal(AiUsageErrorCodes.Unavailable, e.ErrorCode);
    }

    [Fact]
    public async Task Send_NoScopeWithDefaultFeature_EnqueuesOneRequestEvent()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => Json("""{"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":4}}"""),
            AiFeature.ListeningQuiz, true);

        await client.PostAsync(GenerateUrl, new StringContent("{}"));

        var e = kit.Single();
        Assert.Equal(AiFeature.ListeningQuiz, e.Feature);
        Assert.Equal(AiUsageOutcome.Succeeded, e.Outcome);
        Assert.Equal(1, e.Requests);
        Assert.Equal(3, e.InputTokens);
        Assert.Equal(4, e.OutputTokens);
    }

    [Fact]
    public async Task Send_NoScopeWithDefaultFeatureAndServerError_EnqueuesFailedEvent()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => Json("{}", HttpStatusCode.ServiceUnavailable), AiFeature.ListeningQuiz, true);

        await client.PostAsync(GenerateUrl, new StringContent("{}"));

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Failed, e.Outcome);
        Assert.Equal(AiUsageErrorCodes.Unavailable, e.ErrorCode);
    }

    [Fact]
    public async Task Send_NoScopeWithoutDefaultFeature_RecordsNothing()
    {
        var kit = new AiUsageTestKit();
        var logger = new ListLogger();
        var client = Client(kit, _ => Json("{}"), defaultFeature: null, readGeminiUsage: true, logger);

        var response = await client.PostAsync(GenerateUrl, new StringContent("{}"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty(kit.Drain());
        Assert.Contains(logger.Entries, l => l.Level == LogLevel.Warning && l.Message.Contains("without usage scope"));
    }

    [Fact]
    public async Task Send_SelfHostedClient_NeverReadsBody()
    {
        var kit = new AiUsageTestKit();
        var stream = new GuardStream();
        stream.Write(Encoding.UTF8.GetBytes("""{"usageMetadata":{"promptTokenCount":5}}"""));
        stream.Position = 0;
        var client = Client(kit, _ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(stream) },
            AiFeature.PronunciationScoring, readGeminiUsage: false);
        using (var scope = kit.Tracker.Begin(AiFeature.PronunciationScoring, CancellationToken.None))
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "http://localhost:8001/score") { Content = new StringContent("{}") };
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            scope.Succeeded();
        }

        Assert.False(stream.WasRead);
        var e = kit.Single();
        Assert.Null(e.Model);
        Assert.Null(e.InputTokens);
        Assert.Equal(1, e.Requests);
    }

    private sealed class DisposeTrackingContent : HttpContent
    {
        public bool Disposed { get; private set; }

        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) =>
            throw new OperationCanceledException();

        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context, CancellationToken cancellationToken) =>
            throw new OperationCanceledException(cancellationToken);

        protected override bool TryComputeLength(out long length)
        {
            length = 0;
            return false;
        }

        protected override void Dispose(bool disposing)
        {
            Disposed = true;
            base.Dispose(disposing);
        }
    }

    [Fact]
    public async Task Send_CancelledWhileReadingTokens_DisposesTheResponse()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var content = new DisposeTrackingContent();
        var client = Client(kit, _ =>
        {
            cts.Cancel();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }, AiFeature.CatalogReview, true);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            client.PostAsync(GenerateUrl, new StringContent("{}"), cts.Token));

        Assert.True(content.Disposed);
    }
}
