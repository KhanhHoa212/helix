using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

public class GeminiClassAssistantInterpreterTests
{
    private sealed record Captured(Uri Uri, string Body);

    private sealed class ListLogger : ILogger<GeminiClassAssistantInterpreter>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Entries.Add((logLevel, formatter(state, exception)));
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder, TimeSpan? delay = null) : HttpMessageHandler
    {
        public List<Captured> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(new Captured(request.RequestUri!, request.Content!.ReadAsStringAsync(cancellationToken).Result));
            if (delay is { } wait) await Task.Delay(wait, cancellationToken);
            return responder(request);
        }
    }

    private const string InterpretationJson =
        """{"intent":"provide_info","courseId":12,"slots":[{"day":"Monday","start":"19:00","end":"21:00"}]}""";

    private static HttpResponseMessage Ok(string interpretation = InterpretationJson) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(JsonSerializer.Serialize(new
        {
            candidates = new[]
            {
                new { finishReason = "STOP", content = new { parts = new[] { new { text = interpretation } } } }
            },
            usageMetadata = new { promptTokenCount = 120, candidatesTokenCount = 30 }
        }), Encoding.UTF8, "application/json")
    };

    private static AssistantInterpretationRequest Request() => new(
        "tao lop", new DateOnly(2026, 11, 25), "vi", ClassAssistantDraft.Empty, [],
        [new AssistantCourseOption(12, "IELTS B1", "Hope 2026", null, null)],
        [new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))], true);

    private static GeminiClassAssistantInterpreter Build(StubHandler handler, GeminiOptions? gemini = null,
        AssistantOptions? assistant = null) => new(new HttpClient(handler),
        Options.Create(gemini ?? new GeminiOptions { ApiKey = "test-key", Model = "m", FastModel = "f" }),
        Options.Create(assistant ?? new AssistantOptions()));

    [Fact]
    public async Task InterpretAsync_WithValidResponse_ReturnsInterpretationAndTokenCounts()
    {
        var handler = new StubHandler(_ => Ok());

        var result = await Build(handler).InterpretAsync(Request(), default);

        Assert.Null(result.ErrorCode);
        Assert.Equal(AssistantIntent.ProvideInfo, result.Interpretation!.Intent);
        Assert.Equal(12, result.Interpretation.CourseId);
        Assert.Equal(120, result.InputTokens);
        Assert.Equal(30, result.OutputTokens);
        Assert.Equal("m", result.Model);
    }

    [Fact]
    public async Task InterpretAsync_SendsResponseSchemaAndZeroTemperature()
    {
        var handler = new StubHandler(_ => Ok());

        await Build(handler).InterpretAsync(Request(), default);

        using var body = JsonDocument.Parse(Assert.Single(handler.Requests).Body);
        var generation = body.RootElement.GetProperty("generationConfig");
        Assert.Equal(0, generation.GetProperty("temperature").GetDouble());
        Assert.Equal("application/json", generation.GetProperty("responseMimeType").GetString());
        Assert.True(generation.TryGetProperty("responseSchema", out _));
        Assert.False(body.RootElement.TryGetProperty("tools", out _));
    }

    [Fact]
    public void Models_RejectsCredentialsInPrimaryAndFallbackSettings()
    {
        var config = new GeminiOptions { ApiKey = "test-credential" };
        var assistant = new AssistantOptions { Model = config.ApiKey, FallbackModels = "AIzaSynthetic,gemini-2.5-flash" };
        Assert.Equal(["gemini-2.5-flash"], GeminiClassAssistantInterpreter.Models(config, assistant));
        assistant.FallbackModels = "AIzaSynthetic";
        Assert.Empty(GeminiClassAssistantInterpreter.Models(config, assistant));
    }

    [Fact]
    public async Task InterpretAsync_WhenPrimaryModelReturns429_UsesFallbackModel()
    {
        var calls = 0;
        var handler = new StubHandler(_ => ++calls == 1 ? new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Content = new StringContent("{}") } : Ok());
        var assistant = new AssistantOptions { Model = "a", FallbackModels = "b" };

        var result = await Build(handler, assistant: assistant).InterpretAsync(Request(), default);

        Assert.Equal(2, handler.Requests.Count);
        Assert.Contains("models/a:generateContent", handler.Requests[0].Uri.AbsolutePath);
        Assert.Contains("models/b:generateContent", handler.Requests[1].Uri.AbsolutePath);
        Assert.Equal("b", result.Model);
        Assert.Null(result.ErrorCode);
    }

    [Fact]
    public async Task InterpretAsync_WhenProviderRejects_LogsStatusWithoutContent()
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.PaymentRequired)
        {
            Content = new StringContent("""{"error":{"code":402,"status":"FAILED_PRECONDITION","message":"secret provider text"}}""")
        });
        var logger = new ListLogger();
        var interpreter = new GeminiClassAssistantInterpreter(new HttpClient(handler),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "model-x", FastModel = "f" }),
            Options.Create(new AssistantOptions()), logger);

        var result = await interpreter.InterpretAsync(Request(), default);

        Assert.Equal(AssistantErrorCodes.Failed, result.ErrorCode);
        var entry = Assert.Single(logger.Entries);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.Contains("402", entry.Message);
        Assert.Contains("model-x", entry.Message);
        Assert.Contains("FAILED_PRECONDITION", entry.Message);
        Assert.DoesNotContain("tao lop", entry.Message);
        Assert.DoesNotContain("test-key", entry.Message);
        Assert.DoesNotContain("secret provider text", entry.Message);
    }

    [Fact]
    public async Task InterpretAsync_GivesThePrimaryModelTheWholeSharedBudget()
    {
        // The default budget is 5 seconds at least. With two fallbacks, an even split would cut this 2.5 second answer off at ~1.7 s.
        var handler = new StubHandler(_ => Ok(), TimeSpan.FromMilliseconds(2500));
        var assistant = new AssistantOptions { Model = "a", FallbackModels = "b,c", TimeoutSeconds = 5 };

        var result = await Build(handler, assistant: assistant).InterpretAsync(Request(), default);

        Assert.Null(result.ErrorCode);
        Assert.Single(handler.Requests);
        Assert.Equal("a", result.Model);
    }

    [Fact]
    public async Task InterpretAsync_WhenThePrimaryModelHangsUntilTheBudgetEnds_FailsWithoutStartingAnotherAttempt()
    {
        var handler = new StubHandler(_ => Ok(), TimeSpan.FromSeconds(30));
        var assistant = new AssistantOptions { Model = "a", FallbackModels = "b", TimeoutSeconds = 5 };

        var result = await Build(handler, assistant: assistant).InterpretAsync(Request(), default);

        Assert.Equal(AssistantErrorCodes.Timeout, result.ErrorCode);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task InterpretAsync_WithoutAssistantModel_UsesGeminiModelNotFastModel()
    {
        var handler = new StubHandler(_ => Ok());

        await Build(handler).InterpretAsync(Request(), default);

        Assert.Contains("models/m:generateContent", Assert.Single(handler.Requests).Uri.AbsolutePath);
    }

    [Fact]
    public async Task InterpretAsync_WithoutAssistantFallbackModels_UsesGeminiFallbackModels()
    {
        var calls = 0;
        var handler = new StubHandler(_ => ++calls == 1 ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable) { Content = new StringContent("{}") } : Ok());
        var gemini = new GeminiOptions { ApiKey = "k", Model = "m", FallbackModels = "g1, m ,g1" };

        await Build(handler, gemini).InterpretAsync(Request(), default);

        Assert.Equal(2, handler.Requests.Count);
        Assert.Contains("models/g1:generateContent", handler.Requests[1].Uri.AbsolutePath);
    }

    [Fact]
    public async Task InterpretAsync_WithFlashModel_SendsZeroThinkingBudget()
    {
        var handler = new StubHandler(_ => Ok());
        var assistant = new AssistantOptions { Model = "gemini-2.5-flash" };

        await Build(handler, assistant: assistant).InterpretAsync(Request(), default);

        using var body = JsonDocument.Parse(Assert.Single(handler.Requests).Body);
        var thinking = body.RootElement.GetProperty("generationConfig").GetProperty("thinkingConfig");
        Assert.Equal(0, thinking.GetProperty("thinkingBudget").GetInt32());
    }

    [Fact]
    public async Task InterpretAsync_WithNonFlashModel_OmitsThinkingConfig()
    {
        var handler = new StubHandler(_ => Ok());
        var assistant = new AssistantOptions { Model = "gemini-2.0-flash" };

        await Build(handler, assistant: assistant).InterpretAsync(Request(), default);

        using var body = JsonDocument.Parse(Assert.Single(handler.Requests).Body);
        Assert.False(body.RootElement.GetProperty("generationConfig").TryGetProperty("thinkingConfig", out _));
    }

    [Fact]
    public async Task InterpretAsync_WhenAllModelsFail_ReturnsFailedCode()
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError) { Content = new StringContent("{}") });
        var assistant = new AssistantOptions { Model = "a", FallbackModels = "b" };

        var result = await Build(handler, assistant: assistant).InterpretAsync(Request(), default);

        Assert.Equal(2, handler.Requests.Count);
        Assert.Null(result.Interpretation);
        Assert.Equal(AssistantErrorCodes.Failed, result.ErrorCode);
    }

    [Fact]
    public async Task InterpretAsync_WhenAnswerIsNotUsable_ReturnsInvalidResult()
    {
        var handler = new StubHandler(_ => Ok("""{"intent":"drop_tables"}"""));

        var result = await Build(handler).InterpretAsync(Request(), default);

        Assert.Null(result.Interpretation);
        Assert.Equal(AssistantErrorCodes.InvalidResult, result.ErrorCode);
    }

    [Fact]
    public async Task InterpretAsync_WhenApiKeyMissing_ReportsNotConfiguredWithoutRequest()
    {
        var handler = new StubHandler(_ => Ok());
        var interpreter = Build(handler, new GeminiOptions { ApiKey = "" });

        var result = await interpreter.InterpretAsync(Request(), default);

        Assert.False(interpreter.IsConfigured);
        Assert.Empty(handler.Requests);
        Assert.Equal(AssistantErrorCodes.NotConfigured, result.ErrorCode);
    }
}
