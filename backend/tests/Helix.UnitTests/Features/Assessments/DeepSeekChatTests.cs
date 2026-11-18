using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.Assessments;

// What the DeepSeek integration sends and how it reads the answer. The documented contract (OpenAI-compatible
// /chat/completions with Bearer auth, response_format json_object, a thinking switch and finish_reason) is pinned here
// because a typo in a model id or a wire field only shows up against the live service.
internal sealed class ScriptedHandler(params Func<HttpRequestMessage, HttpResponseMessage>[] steps) : HttpMessageHandler
{
    public List<(Uri Url, string? Authorization, string Body)> Requests { get; } = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
        Requests.Add((request.RequestUri!, request.Headers.Authorization?.ToString(), body));
        return steps[Math.Min(Requests.Count - 1, steps.Length - 1)](request);
    }

    public JsonElement Body(int index) => JsonDocument.Parse(Requests[index].Body).RootElement.Clone();
}

internal static class DeepSeekReplies
{
    public static HttpResponseMessage Json(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    // A successful chat completion whose message content is the JSON the prompt asked for.
    public static HttpResponseMessage Ok(string content, string? finishReason = "stop") => Json(HttpStatusCode.OK,
        JsonSerializer.Serialize(new
        {
            id = "chatcmpl-test",
            @object = "chat.completion",
            choices = new[] { new { index = 0, finish_reason = finishReason, message = new { role = "assistant", content } } }
        }));

    public static Func<HttpRequestMessage, HttpResponseMessage> Respond(HttpResponseMessage response) => _ => response;
    public static Func<HttpRequestMessage, HttpResponseMessage> Status(HttpStatusCode status, string body = "{}") => _ => Json(status, body);
}

public sealed class DeepSeekChatTests
{
    private static DeepSeekOptions Options(Action<DeepSeekOptions>? tweak = null)
    {
        var options = new DeepSeekOptions { ApiKey = "synthetic-test-only", TransientRetryDelayMilliseconds = 0 };
        tweak?.Invoke(options);
        return options;
    }

    private static Task<DeepSeekReply> Send(ScriptedHandler handler, DeepSeekOptions options,
        DeepSeekTask task = DeepSeekTask.Complete, CancellationToken ct = default) =>
        DeepSeekChat.SendJsonAsync(new HttpClient(handler), options, task, "Return JSON {\"ok\":true}", ct);

    private static Func<HttpRequestMessage, HttpResponseMessage> Success => _ => DeepSeekReplies.Ok("""{"ok":true}""");

    [Fact]
    public async Task Request_UsesTheOfficialEndpoint_BearerKeyAndJsonMode()
    {
        var handler = new ScriptedHandler(Success);

        var reply = await Send(handler, Options());

        Assert.Null(reply.ErrorCode);
        Assert.Equal("""{"ok":true}""", reply.Text);
        var request = Assert.Single(handler.Requests);
        Assert.Equal("https://api.deepseek.com/chat/completions", request.Url.ToString());
        Assert.Equal("Bearer synthetic-test-only", request.Authorization);
        var body = handler.Body(0);
        Assert.Equal("deepseek-flash", body.GetProperty("model").GetString());
        Assert.Equal("json_object", body.GetProperty("response_format").GetProperty("type").GetString());
        Assert.False(body.GetProperty("stream").GetBoolean());
        var message = Assert.Single(body.GetProperty("messages").EnumerateArray());
        Assert.Equal("user", message.GetProperty("role").GetString());
        Assert.Contains("Return JSON", message.GetProperty("content").GetString());
        // The key is a header; it must never travel in the body or the address.
        Assert.DoesNotContain("synthetic-test-only", request.Body);
        Assert.DoesNotContain("synthetic-test-only", request.Url.ToString());
    }

    [Theory]
    [InlineData("Extract", "disabled", true)]
    [InlineData("Generate", "enabled", false)]
    [InlineData("Complete", "enabled", false)]
    [InlineData("Review", "disabled", true)]
    [InlineData("Feedback", "disabled", true)]
    public async Task Thinking_FollowsTheTask_AndTemperatureIsOnlySentWhenThinkingIsOff(string taskName, string thinking, bool sendsTemperature)
    {
        var task = Enum.Parse<DeepSeekTask>(taskName);
        var handler = new ScriptedHandler(Success);

        await Send(handler, Options(), task);

        var body = handler.Body(0);
        Assert.Equal(thinking, body.GetProperty("thinking").GetProperty("type").GetString());
        Assert.Equal(sendsTemperature, body.TryGetProperty("temperature", out _));
        // A gateway that ignores the thinking switch still stops reasoning when reasoning_effort is none (and only then).
        Assert.Equal(sendsTemperature, body.TryGetProperty("reasoning_effort", out var effort) && effort.GetString() == "none");
    }

    [Fact]
    public async Task Thinking_CanBeSwitchedPerTask()
    {
        var handler = new ScriptedHandler(Success);

        await Send(handler, Options(o => { o.ExtractThinking = true; o.CompleteThinking = false; }), DeepSeekTask.Extract);
        await Send(handler, Options(o => { o.ExtractThinking = true; o.CompleteThinking = false; }), DeepSeekTask.Complete);

        Assert.Equal("enabled", handler.Body(0).GetProperty("thinking").GetProperty("type").GetString());
        Assert.Equal("disabled", handler.Body(1).GetProperty("thinking").GetProperty("type").GetString());
    }

[Fact]
    public async Task ReasoningEffortNone_CanBeTurnedOff_ForAGatewayThatRejectsIt()
    {
        var handler = new ScriptedHandler(Success);

        await Send(handler, Options(o => o.SendReasoningEffortNone = false), DeepSeekTask.Review);

        var body = handler.Body(0);
        Assert.Equal("disabled", body.GetProperty("thinking").GetProperty("type").GetString());
        Assert.False(body.TryGetProperty("reasoning_effort", out _));
    }

    [Fact]
    public async Task WhileThinking_NoReasoningEffortIsSent_SoTheProviderDefaultApplies()
    {
        var handler = new ScriptedHandler(Success);

        await Send(handler, Options(), DeepSeekTask.Complete);

        Assert.False(handler.Body(0).TryGetProperty("reasoning_effort", out _));
    }

    [Theory]
    [InlineData("Extract", 32000, 32000)]
    [InlineData("Generate", 32000, 32000)]
    [InlineData("Review", 32000, 16000)]
    [InlineData("Feedback", 32000, 16000)]
    [InlineData("Extract", 99999999, 393216)]
    [InlineData("Extract", 5, 1000)]
    [InlineData("Review", 8000, 8000)]
    public async Task MaxTokens_IsCappedPerTaskAndKeptInsideTheDocumentedRange(string taskName, int configured, int expected)
    {
        var task = Enum.Parse<DeepSeekTask>(taskName);
        var handler = new ScriptedHandler(Success);

        await Send(handler, Options(o => o.MaxOutputTokens = configured), task);

        Assert.Equal(expected, handler.Body(0).GetProperty("max_tokens").GetInt32());
    }

    [Theory]
    [InlineData("https://api.deepseek.com/", "https://api.deepseek.com/chat/completions")]
    [InlineData("https://gateway.example.com/v1", "https://gateway.example.com/v1/chat/completions")]
    [InlineData("http://localhost:5999", "http://localhost:5999/chat/completions")]
    [InlineData("http://127.0.0.1:5999/", "http://127.0.0.1:5999/chat/completions")]
    public async Task BaseUrl_IsUsedAsGiven_WithTheChatPathAppended(string baseUrl, string expected)
    {
        var handler = new ScriptedHandler(Success);

        await Send(handler, Options(o => o.BaseUrl = baseUrl));

        Assert.Equal(expected, handler.Requests[0].Url.ToString());
    }

    [Theory]
    [InlineData("http://api.example.com")]
    [InlineData("ftp://api.example.com")]
    [InlineData("not a url")]
    [InlineData("")]
    public async Task UnsafeOrInvalidBaseUrl_IsNotConfigured_AndNothingIsSent(string baseUrl)
    {
        var handler = new ScriptedHandler(Success);

        var reply = await Send(handler, Options(o => o.BaseUrl = baseUrl));

        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", reply.ErrorCode);
        Assert.Empty(handler.Requests);
    }

    [Theory]
    [InlineData("", "deepseek-flash")]
    [InlineData("   ", "deepseek-flash")]
    [InlineData("synthetic-test-only", "")]
    public async Task MissingKeyOrModel_IsNotConfigured_AndNothingIsSent(string key, string model)
    {
        var handler = new ScriptedHandler(Success);

        var reply = await Send(handler, Options(o => { o.ApiKey = key; o.Model = model; }));

        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", reply.ErrorCode);
        Assert.Empty(handler.Requests);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "{}", "CATALOG_AI_ACCESS_DENIED")]
    [InlineData(HttpStatusCode.Forbidden, "{}", "CATALOG_AI_ACCESS_DENIED")]
    [InlineData(HttpStatusCode.PaymentRequired, """{"error":{"message":"Insufficient Balance"}}""", "CATALOG_AI_BALANCE_EXHAUSTED")]
    [InlineData(HttpStatusCode.NotFound, "{}", "CATALOG_AI_MODEL_UNAVAILABLE")]
    [InlineData(HttpStatusCode.BadRequest, """{"error":{"message":"Model Not Exist"}}""", "CATALOG_AI_MODEL_UNAVAILABLE")]
    [InlineData(HttpStatusCode.BadRequest, """{"error":{"message":"The model deepseek-v4.1-flash is not supported"}}""", "CATALOG_AI_MODEL_UNAVAILABLE")]
    [InlineData(HttpStatusCode.BadRequest, """{"error":{"message":"Invalid request body"}}""", "CATALOG_AI_REQUEST_FAILED")]
    [InlineData(HttpStatusCode.UnprocessableEntity, """{"error":{"message":"Invalid parameter"}}""", "CATALOG_AI_REQUEST_FAILED")]
    public async Task ClientErrors_AreMappedToCatalogCodes_AndNeverRepeated(HttpStatusCode status, string body, string expectedCode)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(status, body), Success);

        var reply = await Send(handler, Options());

        Assert.Equal(expectedCode, reply.ErrorCode);
        Assert.Null(reply.Text);
        Assert.Single(handler.Requests);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, "CATALOG_AI_RATE_LIMITED")]
    [InlineData(HttpStatusCode.InternalServerError, "CATALOG_AI_UNAVAILABLE")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "CATALOG_AI_UNAVAILABLE")]
    public async Task TransientErrors_AreRepeatedThenReported(HttpStatusCode status, string expectedCode)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(status));

        var reply = await Send(handler, Options());

        Assert.Equal(expectedCode, reply.ErrorCode);
        Assert.Equal(3, handler.Requests.Count); // the first attempt plus two retries
    }

    [Theory]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task TransientError_ThenSuccess_ReturnsTheAnswer(HttpStatusCode status)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(status), Success);

        var reply = await Send(handler, Options());

        Assert.Null(reply.ErrorCode);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task DroppedConnection_ThenSuccess_ReturnsTheAnswer()
    {
        var handler = new ScriptedHandler(_ => throw new HttpRequestException("connection reset"), Success);

        var reply = await Send(handler, Options());

        Assert.Null(reply.ErrorCode);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task DroppedConnection_EveryTime_ReportsUnavailable()
    {
        var handler = new ScriptedHandler(_ => throw new HttpRequestException("connection reset"));

        var reply = await Send(handler, Options());

        Assert.Equal("CATALOG_AI_UNAVAILABLE", reply.ErrorCode);
        Assert.Equal(3, handler.Requests.Count);
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 2)]
    [InlineData(3, 4)]
    [InlineData(10, 4)] // never more than three retries
    [InlineData(-5, 1)]
    public async Task RetryCount_IsHonouredAndCapped(int retries, int expectedRequests)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.ServiceUnavailable));

        await Send(handler, Options(o => o.TransientRetryCount = retries));

        Assert.Equal(expectedRequests, handler.Requests.Count);
    }

    [Theory]
    [InlineData("length")]
    [InlineData("content_filter")]
    [InlineData("insufficient_system_resource")]
    [InlineData("aborted")]
    public async Task AnAnswerThatDidNotStopNormally_IsIncomplete(string finishReason)
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok("""{"partial":"cut off""", finishReason));

        var reply = await Send(handler, Options());

        Assert.Equal("CATALOG_AI_INCOMPLETE_OUTPUT", reply.ErrorCode);
        Assert.Null(reply.Text);
    }

    [Fact]
    public async Task AMissingFinishReason_IsAcceptedWhenThereIsContent()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Json(HttpStatusCode.OK,
            """{"choices":[{"message":{"role":"assistant","content":"{\"ok\":true}"}}]}"""));

        var reply = await Send(handler, Options());

        Assert.Null(reply.ErrorCode);
        Assert.Equal("""{"ok":true}""", reply.Text);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("""{"choices":[]}""")]
    [InlineData("""{"choices":"x"}""")]
    [InlineData("""{"choices":[{"finish_reason":"stop"}]}""")]
    [InlineData("""{"choices":[{"finish_reason":"stop","message":{"content":null}}]}""")]
    [InlineData("""{"choices":[{"finish_reason":"stop","message":{"content":"   "}}]}""")]
    [InlineData("this is not json")]
    public async Task AnUnreadableEnvelope_IsInvalidOutput(string body)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.OK, body));

        var reply = await Send(handler, Options());

        Assert.Equal("CATALOG_AI_INVALID_OUTPUT", reply.ErrorCode);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task ReasoningContent_IsIgnored_OnlyTheAnswerIsReturned()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.OK,
            """{"choices":[{"finish_reason":"stop","message":{"role":"assistant","reasoning_content":"thinking out loud","content":"{\"ok\":true}"}}]}"""));

        var reply = await Send(handler, Options(), DeepSeekTask.Generate);

        Assert.Equal("""{"ok":true}""", reply.Text);
    }

    [Fact]
    public async Task ACancelledCall_PropagatesInsteadOfBeingReportedAsAProviderFailure()
    {
        using var cancelled = new CancellationTokenSource();
        var handler = new ScriptedHandler(_ =>
        {
            cancelled.Cancel(); // the caller's time budget ends right after the first failure
            return DeepSeekReplies.Json(HttpStatusCode.ServiceUnavailable, "{}");
        });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Send(handler, Options(), ct: cancelled.Token));
        Assert.Single(handler.Requests);
    }
}
