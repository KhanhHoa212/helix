using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.Assessments;

// One overloaded provider response (HTTP 503) must not leave part of a document uncompleted, so transient failures are
// repeated a bounded number of times. Daily quota, denied access and malformed requests would only fail again.
public sealed class GeminiCatalogQuestionCompleterRetryTests
{
    private static readonly string Success = JsonSerializer.Serialize(new
    {
        candidates = new[]
        {
            new
            {
                finishReason = "STOP",
                content = new
                {
                    parts = new[]
                    {
                        new
                        {
                            text = """{"items":[{"itemKey":"p1#0","independentAnswerKeys":["B"],"confident":true,"explanationVi":"Giải thích.","suggestedCefr":"A2","rationale":"ok"}]}"""
                        }
                    }
                }
            }
        }
    });

    private static HttpResponseMessage Json(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    // Each step is either a response or an exception, replayed in order; the number of requests actually sent is counted.
    private sealed class Script(params Func<HttpResponseMessage>[] steps) : HttpMessageHandler
    {
        public int Requests { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var step = steps[Math.Min(Requests, steps.Length - 1)];
            Requests++;
            return Task.FromResult(step());
        }
    }

    private static CatalogCompletionRequest Request() => new(10,
        [new(101, 10, "Page 1", "She ____ here since 2020.")],
        [new("p1#0", "Grammar", "SingleChoice", "She ____ here since 2020.",
            [new("A", "lives", 0, false), new("B", "has lived", 1, false)], null, null, new(true, true, true))]);

    private static GeminiCatalogQuestionCompleter Completer(Script script, int retries = 2) => new(
        new HttpClient(script),
        Options.Create(new GeminiOptions
        {
            ApiKey = "synthetic-test-only",
            Model = "gemini-2.5-flash",
            TransientRetryCount = retries,
            TransientRetryDelayMilliseconds = 0
        }));

    [Fact]
    public async Task ServiceUnavailable_ThenSuccess_ReturnsTheCompletion()
    {
        var script = new Script(() => Json(HttpStatusCode.ServiceUnavailable, "{}"), () => Json(HttpStatusCode.OK, Success));

        var result = await Completer(script).CompleteAsync(Request(), default);

        Assert.Null(result.ErrorCode);
        Assert.Equal(2, script.Requests);
        Assert.Equal("B", Assert.Single(result.Items).IndependentAnswerKeys.Single());
    }

    [Fact]
    public async Task ServiceUnavailable_EveryTime_StopsAfterTheConfiguredRetries()
    {
        var script = new Script(() => Json(HttpStatusCode.ServiceUnavailable, "{}"));

        var result = await Completer(script, retries: 2).CompleteAsync(Request(), default);

        Assert.Equal("CATALOG_AI_UNAVAILABLE", result.ErrorCode);
        Assert.Equal(3, script.Requests); // the first attempt plus two retries
        Assert.Empty(result.Items);
    }

    [Fact]
    public async Task RetriesDisabled_SendsASingleRequest()
    {
        var script = new Script(() => Json(HttpStatusCode.ServiceUnavailable, "{}"), () => Json(HttpStatusCode.OK, Success));

        var result = await Completer(script, retries: 0).CompleteAsync(Request(), default);

        Assert.Equal("CATALOG_AI_UNAVAILABLE", result.ErrorCode);
        Assert.Equal(1, script.Requests);
    }

    [Fact]
    public async Task PerMinuteRateLimit_IsRepeated()
    {
        var script = new Script(
            () => Json(HttpStatusCode.TooManyRequests, """{"error":{"message":"quota exceeded: PerMinute"}}"""),
            () => Json(HttpStatusCode.OK, Success));

        var result = await Completer(script).CompleteAsync(Request(), default);

        Assert.Null(result.ErrorCode);
        Assert.Equal(2, script.Requests);
    }

    [Fact]
    public async Task DailyQuotaExhausted_IsNotRepeated()
    {
        var script = new Script(
            () => Json(HttpStatusCode.TooManyRequests, """{"error":{"message":"quota exceeded: GenerateRequestsPerDay"}}"""),
            () => Json(HttpStatusCode.OK, Success));

        var result = await Completer(script).CompleteAsync(Request(), default);

        Assert.Equal("CATALOG_AI_QUOTA_EXHAUSTED", result.ErrorCode);
        Assert.Equal(1, script.Requests);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "CATALOG_AI_REQUEST_FAILED")]
    [InlineData(HttpStatusCode.Unauthorized, "CATALOG_AI_ACCESS_DENIED")]
    [InlineData(HttpStatusCode.Forbidden, "CATALOG_AI_ACCESS_DENIED")]
    [InlineData(HttpStatusCode.NotFound, "CATALOG_AI_MODEL_UNAVAILABLE")]
    public async Task ClientErrors_AreNotRepeated(HttpStatusCode status, string expectedCode)
    {
        var script = new Script(() => Json(status, "{}"), () => Json(HttpStatusCode.OK, Success));

        var result = await Completer(script).CompleteAsync(Request(), default);

        Assert.Equal(expectedCode, result.ErrorCode);
        Assert.Equal(1, script.Requests);
    }

    [Fact]
    public async Task DroppedConnection_ThenSuccess_ReturnsTheCompletion()
    {
        var script = new Script(() => throw new HttpRequestException("connection reset"), () => Json(HttpStatusCode.OK, Success));

        var result = await Completer(script).CompleteAsync(Request(), default);

        Assert.Null(result.ErrorCode);
        Assert.Equal(2, script.Requests);
    }

    [Fact]
    public async Task CancelledWhileWaitingToRetry_IsNotSwallowedAsAProviderFailure()
    {
        using var cancelled = new CancellationTokenSource();
        var script = new Script(() =>
        {
            cancelled.Cancel(); // the caller's time budget ends right after the first failure
            return Json(HttpStatusCode.ServiceUnavailable, "{}");
        });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => Completer(script).CompleteAsync(Request(), cancelled.Token));
        Assert.Equal(1, script.Requests);
    }
}
