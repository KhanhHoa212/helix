using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Moq;

namespace Helix.UnitTests.Services;

public sealed class GeminiClassAssistantAgentTests
{
    private static readonly DateOnly Today = new(2026, 12, 3);

    private sealed class SequenceHttpHandler(params Func<HttpRequestMessage, string, HttpResponseMessage>[] steps)
        : HttpMessageHandler
    {
        private int _index;
        public List<JsonDocument> RequestBodies { get; } = [];
        public List<string> Urls { get; } = [];
        public List<string?> ApiKeys { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var bodyText = request.Content is null ? "{}" : await request.Content.ReadAsStringAsync(ct);
            RequestBodies.Add(JsonDocument.Parse(bodyText));
            Urls.Add(request.RequestUri?.ToString() ?? string.Empty);
            ApiKeys.Add(request.Headers.TryGetValues("x-goog-api-key", out var values) ? values.FirstOrDefault() : null);

            var stepIndex = Math.Min(_index++, steps.Length - 1);
            return steps[stepIndex](request, bodyText);
        }
    }

    private static HttpResponseMessage JsonResponse(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static AssistantAgentRequest SampleRequest(
        ClassAssistantDraft? draft = null,
        IReadOnlyList<AssistantAgentMessage>? history = null) =>
        new(
            CoordinatorMessage: "kiểm tra giúp mình mentor nào rảnh thứ 2 4 6 tối",
            Today: Today,
            Language: "vi",
            InitialDraft: draft ?? ClassAssistantDraft.Empty,
            History: history ?? [],
            OpenCourses:
            [
                new AssistantCourseOption(10, "AI PRO", "Hope 2027", new(2027, 1, 1), new(2027, 6, 30), ProgramStatus.Active, 1)
            ],
            OpenPrograms:
            [
                new AssistantProgramOption(1, "Hope 2027", new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero),
                    new(2027, 1, 1), new(2027, 6, 30), ProgramStatus.Active)
            ],
            Timetable:
            [
                new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))
            ],
            TimetableConfigured: true);

    private static IOptions<GeminiOptions> GeminiCfg(string apiKey = "secret-key") =>
        Options.Create(new GeminiOptions { ApiKey = apiKey, Model = "gemini-2.5-flash" });

    private static IOptions<AssistantOptions> AssistantCfg(string? fallback = "gemini-2.5-flash-lite") =>
        Options.Create(new AssistantOptions
        {
            Model = "gemini-2.5-flash",
            FallbackModels = fallback,
            ThinkingBudget = 512,
            TimeoutSeconds = 15
        });

    [Fact]
    public async Task RunTurnAsync_WhenUnconfigured_ReturnsNotConfiguredWithoutHttpCall()
    {
        var handler = new SequenceHttpHandler((_, _) => throw new InvalidOperationException("Must not call HTTP"));
        var agent = new GeminiClassAssistantAgent(
            new HttpClient(handler), GeminiCfg(apiKey: string.Empty), AssistantCfg());
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));

        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.False(agent.IsConfigured);
        Assert.False(result.Succeeded);
        Assert.Equal(AssistantErrorCodes.NotConfigured, result.ErrorCode);
        Assert.Empty(handler.RequestBodies);
    }

    [Fact]
    public async Task RunTurnAsync_WhenModelUsesFunctionCallingWithThoughtSignature_PreservesSignatureAndSkipsThoughtText()
    {
        var hop1Json = """
        {
          "usageMetadata": { "promptTokenCount": 120, "candidatesTokenCount": 30 },
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [
                { "thought": true, "text": "Internal reasoning should never leak to UI" },
                {
                  "functionCall": { "name": "check_mentor_availability", "args": { "nameQuery": "Linh" } },
                  "thoughtSignature": "opaque-sig-25"
                }
              ]
            }
          }]
        }
        """;

        var hop2Json = """
        {
          "usageMetadata": { "promptTokenCount": 180, "candidatesTokenCount": 45 },
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [
                { "thought": true, "text": "Wait let me double check..." },
                { "text": "Mình đã kiểm tra lịch mentor và thấy cô Linh đang rảnh bạn nhé." }
              ]
            }
          }]
        }
        """;

        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, hop1Json),
            (_, _) => JsonResponse(HttpStatusCode.OK, hop2Json));

        var session = new Mock<IAssistantToolSession>();
        var currentState = new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false);
        session.SetupGet(s => s.State).Returns(() => currentState);
        session.Setup(s => s.ExecuteAsync("check_mentor_availability", It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(JsonDocument.Parse("""{"scheduleChecked":true,"mentors":[{"mentorId":7,"fullName":"Phạm Thùy Linh","isFree":true}]}""").RootElement);

        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg("test-api-key"), AssistantCfg());
        var history = new List<AssistantAgentMessage>
        {
            new("model", "Leading model turn should be dropped"),
            new("user", "Xin chào"),
            new("user", "Tôi muốn mở lớp mới")
        };

        var result = await agent.RunTurnAsync(SampleRequest(history: history), session.Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal("Mình đã kiểm tra lịch mentor và thấy cô Linh đang rảnh bạn nhé.", result.ReplyText);
        Assert.DoesNotContain("Internal reasoning", result.ReplyText);
        Assert.DoesNotContain("double check", result.ReplyText);
        Assert.Equal(300, result.InputTokens);
        Assert.Equal(75, result.OutputTokens);
        Assert.Equal("gemini-2.5-flash", result.Model);

        Assert.Equal(2, httpHandler.RequestBodies.Count);
        Assert.All(httpHandler.ApiKeys, k => Assert.Equal("test-api-key", k));

        // Verify Request 1 normalized history alternation and declared tools.
        var req1 = httpHandler.RequestBodies[0].RootElement;
        Assert.True(req1.TryGetProperty("tools", out var toolsEl));
        Assert.Equal(11, toolsEl[0].GetProperty("functionDeclarations").GetArrayLength());
        var req1Contents = req1.GetProperty("contents");
        Assert.Equal(1, req1Contents.GetArrayLength());
        Assert.Equal("user", req1Contents[0].GetProperty("role").GetString());
        Assert.Contains("Xin chào", req1Contents[0].GetProperty("parts")[0].GetProperty("text").GetString());
        Assert.Contains("kiểm tra giúp mình", req1Contents[0].GetProperty("parts")[0].GetProperty("text").GetString());

        // Verify Request 2 preserved raw model content including thoughtSignature + appended functionResponse.
        var req2Contents = httpHandler.RequestBodies[1].RootElement.GetProperty("contents");
        Assert.Equal(3, req2Contents.GetArrayLength());
        var modelTurn = req2Contents[1];
        Assert.Equal("model", modelTurn.GetProperty("role").GetString());
        Assert.Equal("opaque-sig-25", modelTurn.GetProperty("parts")[1].GetProperty("thoughtSignature").GetString());

        var toolResponseTurn = req2Contents[2];
        Assert.Equal("user", toolResponseTurn.GetProperty("role").GetString());
        var fnResp = toolResponseTurn.GetProperty("parts")[0].GetProperty("functionResponse");
        Assert.Equal("check_mentor_availability", fnResp.GetProperty("name").GetString());
        Assert.True(fnResp.GetProperty("response").GetProperty("output").GetProperty("scheduleChecked").GetBoolean());
    }

    [Fact]
    public async Task RunTurnAsync_WhenParallelFunctionCallsInOneHop_ExecutesAllAndSendsSingleFunctionResponseTurn()
    {
        var hop1Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [
                { "functionCall": { "name": "get_school_catalog", "args": {} } },
                { "functionCall": { "name": "configure_new_program_draft", "args": { "enable": true, "name": "Fa26" } } }
              ]
            }
          }]
        }
        """;
        var hop2Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [{ "text": "Mình đã mở bản nháp chương trình Fa26, bạn cho mình xin ngày bắt đầu và kết thúc nhé?" }]
            }
          }]
        }
        """;

        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, hop1Json),
            (_, _) => JsonResponse(HttpStatusCode.OK, hop2Json));

        var executed = new List<string>();
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        session.Setup(s => s.ExecuteAsync(It.IsAny<string>(), It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .Callback<string, JsonElement, CancellationToken>((name, _, _) => executed.Add(name))
            .ReturnsAsync(JsonDocument.Parse("""{"ok":true}""").RootElement);

        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg());
        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal(["get_school_catalog", "configure_new_program_draft"], executed);

        var fnParts = httpHandler.RequestBodies[1].RootElement.GetProperty("contents")[2].GetProperty("parts");
        Assert.Equal(2, fnParts.GetArrayLength());
        Assert.Equal("get_school_catalog", fnParts[0].GetProperty("functionResponse").GetProperty("name").GetString());
        Assert.Equal("configure_new_program_draft", fnParts[1].GetProperty("functionResponse").GetProperty("name").GetString());
    }

    [Fact]
    public async Task RunTurnAsync_ResultListsTheToolsItRan()
    {
        var hop1Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [{ "functionCall": { "name": "get_class_details", "args": { "nameQuery": "A" } } }]
            }
          }]
        }
        """;
        var hop2Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": { "role": "model", "parts": [{ "text": "Lớp A có 24 buổi." }] }
          }]
        }
        """;
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        session.Setup(s => s.ExecuteAsync(It.IsAny<string>(), It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(JsonDocument.Parse("""{"ok":true}""").RootElement);

        var withTool = new GeminiClassAssistantAgent(new HttpClient(new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, hop1Json),
            (_, _) => JsonResponse(HttpStatusCode.OK, hop2Json))), GeminiCfg(), AssistantCfg());
        var result = await withTool.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal(["get_class_details"], result.ToolsUsed);

        var noTool = new GeminiClassAssistantAgent(new HttpClient(new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, hop2Json))), GeminiCfg(), AssistantCfg());
        var plain = await noTool.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.True(plain.Succeeded);
        Assert.NotNull(plain.ToolsUsed);
        Assert.Empty(plain.ToolsUsed!);
    }

    private sealed class RecordingProgress : IAssistantTurnProgress
    {
        public List<AssistantProgressStep> Steps { get; } = [];

        public ValueTask ReportAsync(AssistantProgressStep step, CancellationToken ct)
        {
            Steps.Add(step);
            return ValueTask.CompletedTask;
        }
    }

    [Fact]
    public async Task RunTurnAsync_ReportsThinkingBeforeEachModelCallAndToolStartedBeforeEachTool_InOrder()
    {
        var hop1Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [
                { "functionCall": { "name": "get_school_catalog", "args": { "courseQuery": "Nguyen Van A" } } },
                { "functionCall": { "name": "tool_named_by_the_model", "args": {} } }
              ]
            }
          }]
        }
        """;
        var hop2Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": { "role": "model", "parts": [{ "text": "Xong rồi nhé." }] }
          }]
        }
        """;
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, hop1Json),
            (_, _) => JsonResponse(HttpStatusCode.OK, hop2Json));
        var log = new List<string>();
        var progress = new RecordingProgress();
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        session.Setup(s => s.ExecuteAsync(It.IsAny<string>(), It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .Callback<string, JsonElement, CancellationToken>((name, _, _) => log.Add($"exec:{progress.Steps.Count}:{name}"))
            .ReturnsAsync(JsonDocument.Parse("""{"ok":true}""").RootElement);

        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg());
        var result = await agent.RunTurnAsync(SampleRequest() with { Progress = progress }, session.Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal(
        [
            new AssistantProgressStep(AssistantProgressKind.Thinking, null, 1),
            new AssistantProgressStep(AssistantProgressKind.ToolStarted, "get_school_catalog", 1),
            new AssistantProgressStep(AssistantProgressKind.ToolStarted, "unknown", 1),
            new AssistantProgressStep(AssistantProgressKind.Thinking, null, 2)
        ], progress.Steps);
        // The tool started step was reported before the tool ran: one Thinking, then the first ToolStarted, are already in.
        Assert.Equal(["exec:2:get_school_catalog", "exec:3:tool_named_by_the_model"], log);
        Assert.DoesNotContain("Nguyen", string.Join(" ", progress.Steps.Select(s => s.ToString())));
    }

    [Fact]
    public async Task RunTurnAsync_WhenFirstModelReturns429BeforeDraftMutation_FallsBackToSecondaryModel()
    {
        var fallbackJson = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [{ "text": "Bạn muốn đặt lịch học khung giờ nào?" }]
            }
          }]
        }
        """;

        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.TooManyRequests, """{"error":"quota"}"""),
            (_, _) => JsonResponse(HttpStatusCode.OK, fallbackJson));

        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));

        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal("gemini-2.5-flash-lite", result.Model);
        Assert.Equal(2, httpHandler.Urls.Count);
        Assert.Contains("gemini-2.5-flash:generateContent", httpHandler.Urls[0]);
        Assert.Contains("gemini-2.5-flash-lite:generateContent", httpHandler.Urls[1]);
    }

    [Fact]
    public async Task RunTurnAsync_WhenFirstModelMutatesDraftThenFails_DoesNotReplayOnFallbackModel()
    {
        var hop1Json = """
        {
          "candidates": [{
            "finishReason": "STOP",
            "content": {
              "role": "model",
              "parts": [{ "functionCall": { "name": "configure_new_program_draft", "args": { "enable": true, "name": "Fa26" } } }]
            }
          }]
        }
        """;

        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, hop1Json),
            (_, _) => JsonResponse(HttpStatusCode.InternalServerError, """{"error":"boom"}"""),
            (_, _) => throw new InvalidOperationException("Fallback model must not replay after draft mutation"));

        var state = new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false);
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(() => state);
        session.Setup(s => s.ExecuteAsync("configure_new_program_draft", It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .Callback(() => state = new AssistantAgentExecutionState(
                ClassAssistantDraft.Empty with { NewProgramName = "Fa26", CreatingProgram = true },
                null, false, false))
            .ReturnsAsync(JsonDocument.Parse("""{"ok":true}""").RootElement);

        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.False(result.Succeeded);
        Assert.Equal(AssistantErrorCodes.Failed, result.ErrorCode);
        Assert.Equal("Fa26", result.FinalDraft.NewProgramName);
        Assert.Equal(2, httpHandler.Urls.Count);
    }

    private const string ProgramToolCallJson = """
    {
      "candidates": [{
        "finishReason": "STOP",
        "content": {
          "role": "model",
          "parts": [{ "functionCall": { "name": "configure_new_program_draft", "args": { "enable": true, "name": "Fa26" } } }]
        }
      }]
    }
    """;

    /// <summary>A session whose first tool call changes the draft AND stores a validated evaluation, like the real one.</summary>
    private static Mock<IAssistantToolSession> EvaluatingSession()
    {
        var state = new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false);
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(() => state);
        session.Setup(s => s.ExecuteAsync("configure_new_program_draft", It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                var draft = ClassAssistantDraft.Empty with { NewProgramName = "Fa26", CreatingProgram = true };
                state = new AssistantAgentExecutionState(
                    draft,
                    new DraftEvaluation(draft, [], [], [], false, false, null, ResolvedDraftLabels.None, DraftTarget.Program),
                    false, false);
            })
            .ReturnsAsync(JsonDocument.Parse("""{"ok":true}""").RootElement);
        return session;
    }

    public static TheoryData<string> FailureAfterToolRan => new() { "http500", "httpException", "timeout" };

    private static Func<HttpRequestMessage, string, HttpResponseMessage> FailureStep(string kind) => kind switch
    {
        "http500" => (_, _) => JsonResponse(HttpStatusCode.InternalServerError, """{"error":"boom"}"""),
        "httpException" => (_, _) => throw new HttpRequestException("network down"),
        _ => (_, _) => throw new TaskCanceledException("timed out")
    };

    [Theory]
    [MemberData(nameof(FailureAfterToolRan))]
    public async Task RunTurnAsync_WhenToolsEvaluatedDraftThenModelFails_ReturnsSuccessWithoutReplyAndDoesNotReplay(string kind)
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ProgramToolCallJson),
            FailureStep(kind),
            (_, _) => throw new InvalidOperationException("Fallback model must not replay after draft mutation"));
        var session = EvaluatingSession();
        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.True(result.Succeeded);
        Assert.Null(result.ReplyText);
        Assert.Null(result.ErrorCode);
        Assert.True(result.DraftChanged);
        Assert.NotNull(result.FinalEvaluation);
        Assert.Equal("Fa26", result.FinalDraft.NewProgramName);
        Assert.Equal(2, httpHandler.Urls.Count);
    }

    [Fact]
    public async Task RunTurnAsync_WhenModelThrowsHttpExceptionBeforeAnyTool_FallsBackToNextModel()
    {
        const string okJson = """
        { "candidates": [{ "finishReason": "STOP", "content": { "role": "model", "parts": [{ "text": "Bạn muốn học buổi nào?" }] } }] }
        """;
        var httpHandler = new SequenceHttpHandler(
            (_, _) => throw new HttpRequestException("network down"),
            (_, _) => JsonResponse(HttpStatusCode.OK, okJson));
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.True(result.Succeeded);
        Assert.False(result.DraftChanged);
        Assert.Equal("gemini-2.5-flash-lite", result.Model);
        Assert.Equal(2, httpHandler.Urls.Count);
    }

    [Fact]
    public async Task RunTurnAsync_WhenEveryModelFailsWithoutMutation_ReturnsFailureWithDraftUnchanged()
    {
        var httpHandler = new SequenceHttpHandler((_, _) => throw new HttpRequestException("network down"));
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        Assert.False(result.Succeeded);
        Assert.False(result.DraftChanged);
        Assert.Equal(AssistantErrorCodes.Failed, result.ErrorCode);
    }

    [Theory]
    [InlineData(30, 30)]
    [InlineData(45, 45)]
    [InlineData(5, 10)]
    [InlineData(120, 60)]
    public void Budget_WhenTimeoutConfigured_UsesItWithinTenToSixtySeconds(int configured, int expectedSeconds)
    {
        var budget = GeminiClassAssistantAgent.Budget(new AssistantOptions { TimeoutSeconds = configured });

        Assert.Equal(TimeSpan.FromSeconds(expectedSeconds), budget);
    }

    [Fact]
    public void AssistantOptions_Default_TurnBudgetIsSixtyAndAttemptTimeoutThirtySeconds()
    {
        Assert.Equal(60, new AssistantOptions().TimeoutSeconds);
        Assert.Equal(30, new AssistantOptions().AttemptTimeoutSeconds);
    }

    [Theory]
    [InlineData(30, 30)]
    [InlineData(1, 5)]
    [InlineData(120, 60)]
    public void AttemptTimeout_WhenConfigured_UsesItWithinFiveToSixtySeconds(int configured, int expectedSeconds)
    {
        var timeout = GeminiClassAssistantAgent.AttemptTimeout(new AssistantOptions { AttemptTimeoutSeconds = configured });

        Assert.Equal(TimeSpan.FromSeconds(expectedSeconds), timeout);
    }

    private const string TextAnswerJson = """
        { "candidates": [{ "finishReason": "STOP", "content": { "role": "model", "parts": [{ "text": "Bạn muốn học buổi nào?" }] } }] }
        """;

    /// <summary>A model call that never answers: it only ends when its token is cancelled.</summary>
    private static Func<HttpRequestMessage, string, CancellationToken, Task<HttpResponseMessage>> Hang() =>
        async (_, _, token) =>
        {
            await Task.Delay(Timeout.Infinite, token);
            throw new InvalidOperationException("unreachable");
        };

    private static Func<HttpRequestMessage, string, CancellationToken, Task<HttpResponseMessage>> Answer(string json) =>
        (_, _, _) => Task.FromResult(JsonResponse(HttpStatusCode.OK, json));

    private sealed class AsyncScriptHandler(params Func<HttpRequestMessage, string, CancellationToken, Task<HttpResponseMessage>>[] steps)
        : HttpMessageHandler
    {
        private int _index;
        public List<string> Urls { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Urls.Add(request.RequestUri?.ToString() ?? string.Empty);
            var body = request.Content is null ? "{}" : await request.Content.ReadAsStringAsync(ct);
            return await steps[Math.Min(_index++, steps.Length - 1)](request, body, ct);
        }
    }

    private static Mock<IAssistantToolSession> EmptySession()
    {
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        return session;
    }

    [Fact]
    public async Task RunTurnAsync_WhenPrimaryAttemptExceedsAttemptTimeout_FallsBackToNextModel()
    {
        var handler = new AsyncScriptHandler(Hang(), Answer(TextAnswerJson));
        var agent = new GeminiClassAssistantAgent(new HttpClient(handler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"))
        {
            AttemptTimeoutOverride = TimeSpan.FromMilliseconds(150)
        };

        var result = await agent.RunTurnAsync(SampleRequest(), EmptySession().Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal("gemini-2.5-flash-lite", result.Model);
        Assert.Equal(2, handler.Urls.Count);
        Assert.Contains("gemini-2.5-flash:", handler.Urls[0]);
        Assert.Contains("gemini-2.5-flash-lite:", handler.Urls[1]);
    }

    [Fact]
    public async Task RunTurnAsync_WhenAttemptTimesOutAfterDraftMutated_DoesNotSwitchModel()
    {
        var handler = new AsyncScriptHandler(Answer(ProgramToolCallJson), Hang(), Answer(TextAnswerJson));
        var agent = new GeminiClassAssistantAgent(new HttpClient(handler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"))
        {
            AttemptTimeoutOverride = TimeSpan.FromMilliseconds(150)
        };

        var result = await agent.RunTurnAsync(SampleRequest(), EvaluatingSession().Object, default);

        Assert.True(result.Succeeded);
        Assert.Null(result.ReplyText);
        Assert.True(result.DraftChanged);
        Assert.Equal(2, handler.Urls.Count);
        Assert.All(handler.Urls, url => Assert.Contains("gemini-2.5-flash:", url));
    }

    [Fact]
    public async Task RunTurnAsync_WhenNoFallbackModelAndAttemptTimesOut_FailsWithTimeoutCode()
    {
        var handler = new AsyncScriptHandler(Hang());
        var agent = new GeminiClassAssistantAgent(new HttpClient(handler), GeminiCfg(), AssistantCfg(fallback: null))
        {
            AttemptTimeoutOverride = TimeSpan.FromMilliseconds(150)
        };

        var result = await agent.RunTurnAsync(SampleRequest(), EmptySession().Object, default);

        Assert.False(result.Succeeded);
        Assert.False(result.DraftChanged);
        Assert.Equal(AssistantErrorCodes.Timeout, result.ErrorCode);
        Assert.Equal("ASSISTANT_AI_TIMEOUT", result.ErrorCode);
        Assert.Single(handler.Urls);
    }

    [Fact]
    public async Task RunTurnAsync_WhenCallerCancels_PropagatesCancellationWithoutFallback()
    {
        var handler = new AsyncScriptHandler(Hang(), Answer(TextAnswerJson));
        var agent = new GeminiClassAssistantAgent(new HttpClient(handler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"))
        {
            AttemptTimeoutOverride = TimeSpan.FromSeconds(10)
        };
        using var cts = new CancellationTokenSource();
        cts.CancelAfter(TimeSpan.FromMilliseconds(100));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => agent.RunTurnAsync(SampleRequest(), EmptySession().Object, cts.Token));

        Assert.Single(handler.Urls);
    }

    [Fact]
    public async Task RunTurnAsync_SystemInstruction_RequiresPlainTextAndRestrictsFlowActions()
    {
        const string okJson = """
        { "candidates": [{ "finishReason": "STOP", "content": { "role": "model", "parts": [{ "text": "Xin chào" }] } }] }
        """;
        var httpHandler = new SequenceHttpHandler((_, _) => JsonResponse(HttpStatusCode.OK, okJson));
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg());

        await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        var body = httpHandler.RequestBodies[0].RootElement;
        var instruction = body.GetProperty("systemInstruction").GetProperty("parts")[0].GetProperty("text").GetString()!;
        Assert.Contains("plain text only", instruction);
        Assert.Contains("No markdown", instruction);
        Assert.Contains("reset_all ONLY when the coordinator explicitly asks to start over", instruction);
        Assert.Contains("finish_conversation ONLY to answer", instruction);

        var flowTool = body.GetProperty("tools")[0].GetProperty("functionDeclarations").EnumerateArray()
            .Single(d => d.GetProperty("name").GetString() == "manage_conversation_flow");
        var description = flowTool.GetProperty("description").GetString()!;
        Assert.Contains("ONLY when the coordinator explicitly asks to start over", description);
        Assert.Contains("refused while no such question is waiting", description);
    }

    [Fact]
    public async Task RunTurnAsync_DeclaresTheLookupToolsAndOnlyKnownTools()
    {
        const string okJson = """
        { "candidates": [{ "finishReason": "STOP", "content": { "role": "model", "parts": [{ "text": "Xin chào" }] } }] }
        """;
        var httpHandler = new SequenceHttpHandler((_, _) => JsonResponse(HttpStatusCode.OK, okJson));
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg());

        await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        var declared = httpHandler.RequestBodies[0].RootElement.GetProperty("tools")[0].GetProperty("functionDeclarations")
            .EnumerateArray().Select(d => d.GetProperty("name").GetString()!).ToHashSet();
        Assert.True(declared.SetEquals(AssistantToolNames.Known));
        Assert.Contains("get_class_details", declared);
        Assert.Contains("get_mentor_schedule", declared);
    }

    [Fact]
    public async Task RunTurnAsync_SystemInstruction_RoutesLookupsAndKeepsTheDraft()
    {
        const string okJson = """
        { "candidates": [{ "finishReason": "STOP", "content": { "role": "model", "parts": [{ "text": "Xin chào" }] } }] }
        """;
        var httpHandler = new SequenceHttpHandler((_, _) => JsonResponse(HttpStatusCode.OK, okJson));
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg());

        await agent.RunTurnAsync(SampleRequest(), session.Object, default);

        var instruction = httpHandler.RequestBodies[0].RootElement.GetProperty("systemInstruction").GetProperty("parts")[0]
            .GetProperty("text").GetString()!;
        Assert.Contains("look up existing classes and mentor schedules", instruction);
        Assert.Contains("one class -> get_class_details", instruction);
        Assert.Contains("Looking something up never changes the draft", instruction);
        Assert.Contains("needsChoice", instruction);
        Assert.Contains("call no tool", instruction);
        Assert.Contains("never write 'đã tạo'", instruction);
        Assert.Contains("pass that period as startDate and endDate", instruction);
        Assert.Contains("When currentlyAsking is 'nothing'", instruction);
    }

    private static async Task<string> CaptureSystemInstructionAsync(AssistantAgentRequest request)
    {
        const string okJson = """
        { "candidates": [{ "finishReason": "STOP", "content": { "role": "model", "parts": [{ "text": "Xin chào" }] } }] }
        """;
        var httpHandler = new SequenceHttpHandler((_, _) => JsonResponse(HttpStatusCode.OK, okJson));
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(request.InitialDraft, null, false, false));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg());

        await agent.RunTurnAsync(request, session.Object, default);

        return httpHandler.RequestBodies[0].RootElement.GetProperty("systemInstruction").GetProperty("parts")[0]
            .GetProperty("text").GetString()!;
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RunTurnAsync_WhenNoDraftIsInProgress_SendsCurrentlyAskingNothing(bool createdFlags)
    {
        var draft = ClassAssistantDraft.Empty with { ProgramCreated = createdFlags, CourseCreated = createdFlags };

        var instruction = await CaptureSystemInstructionAsync(SampleRequest(draft));

        Assert.Contains("\"currentlyAsking\":\"nothing\"", instruction);
        Assert.DoesNotContain("\"currentlyAsking\":\"classCourse\"", instruction);
    }

    [Fact]
    public async Task RunTurnAsync_WhenADraftIsInProgress_SendsTheAskingHint()
    {
        var draft = ClassAssistantDraft.Empty with { CourseId = 10 };

        var instruction = await CaptureSystemInstructionAsync(SampleRequest(draft));

        Assert.Contains($"\"currentlyAsking\":\"{ClassAssistantPrompt.AskingHint(draft)}\"", instruction);
        Assert.DoesNotContain("\"currentlyAsking\":\"nothing\"", instruction);
    }

    [Theory]
    [InlineData("en", "English")]
    [InlineData("vi", "Vietnamese")]
    public async Task RunTurnAsync_SystemInstruction_EndsWithTheReplyLanguage(string language, string word)
    {
        var instruction = await CaptureSystemInstructionAsync(SampleRequest() with { Language = language });

        var lastLine = instruction.Split('\n').Select(l => l.TrimEnd('\r')).Last(l => l.Length > 0);
        Assert.StartsWith($"Reply language: write the whole answer in {word},", lastLine);
    }

    private static string ToolCallJson(string tool, int inputTokens, int outputTokens) => $$"""
    {
      "candidates": [{ "finishReason": "STOP", "content": { "role": "model",
        "parts": [{ "functionCall": { "name": "{{tool}}", "args": { "name": "Fa26" } } }] } }],
      "usageMetadata": { "promptTokenCount": {{inputTokens}}, "candidatesTokenCount": {{outputTokens}} }
    }
    """;

    private static string TextJson(string text, int inputTokens, int outputTokens, string finishReason = "STOP") => $$"""
    {
      "candidates": [{ "finishReason": "{{finishReason}}", "content": { "role": "model", "parts": [{ "text": "{{text}}" }] } }],
      "usageMetadata": { "promptTokenCount": {{inputTokens}}, "candidatesTokenCount": {{outputTokens}} }
    }
    """;

    /// <summary>A session that only reads: it never changes the draft, so a failing hop may still fall back to another model.</summary>
    private static Mock<IAssistantToolSession> ReadOnlySession()
    {
        var session = new Mock<IAssistantToolSession>();
        session.SetupGet(s => s.State).Returns(new AssistantAgentExecutionState(ClassAssistantDraft.Empty, null, false, false));
        session.Setup(s => s.ExecuteAsync(It.IsAny<string>(), It.IsAny<JsonElement>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(JsonDocument.Parse("""{"ok":true}""").RootElement);
        return session;
    }

    private sealed class CapturingLogger<T> : ILogger<T>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Entries.Add((logLevel, formatter(state, exception)));
    }

    [Fact]
    public async Task RunTurnAsync_WhenLaterHopTimesOut_ReportsTokensOfEveryHopThatAnswered()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("configure_new_program_draft", 100, 10)),
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("configure_new_program_draft", 200, 20)),
            (_, _) => throw new TaskCanceledException("timed out"));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: null));

        var result = await agent.RunTurnAsync(SampleRequest(), EvaluatingSession().Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal(300, result.InputTokens);
        Assert.Equal(30, result.OutputTokens);
        Assert.Equal(3, httpHandler.Urls.Count);
    }

    [Fact]
    public async Task RunTurnAsync_WhenLaterHopThrowsHttpException_ReportsTokensOfTheHopThatAnswered()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("configure_new_program_draft", 120, 12)),
            (_, _) => throw new HttpRequestException("network down"));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: null));

        var result = await agent.RunTurnAsync(SampleRequest(), EvaluatingSession().Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal(120, result.InputTokens);
        Assert.Equal(12, result.OutputTokens);
    }

    [Fact]
    public async Task RunTurnAsync_WhenFallbackModelAnswers_SumsTokensAcrossModels()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("get_school_catalog", 100, 10)),
            (_, _) => JsonResponse(HttpStatusCode.InternalServerError, """{"error":"boom"}"""),
            (_, _) => JsonResponse(HttpStatusCode.OK, TextJson("Bạn muốn học buổi nào?", 40, 4)));
        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), ReadOnlySession().Object, default);

        Assert.True(result.Succeeded);
        Assert.Equal("gemini-2.5-flash-lite", result.Model);
        Assert.Equal(140, result.InputTokens);
        Assert.Equal(14, result.OutputTokens);
    }

    [Fact]
    public async Task RunTurnAsync_WhenEveryModelFailsAfterAnsweringOnce_FailureStillReportsTheTokens()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("get_school_catalog", 100, 10)),
            (_, _) => JsonResponse(HttpStatusCode.InternalServerError, """{"error":"boom"}"""),
            (_, _) => JsonResponse(HttpStatusCode.InternalServerError, """{"error":"boom"}"""));
        var agent = new GeminiClassAssistantAgent(
            new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: "gemini-2.5-flash-lite"));

        var result = await agent.RunTurnAsync(SampleRequest(), ReadOnlySession().Object, default);

        Assert.False(result.Succeeded);
        Assert.Equal(100, result.InputTokens);
        Assert.Equal(10, result.OutputTokens);
    }

    [Fact]
    public async Task RunTurnAsync_WhenNoResponseCarriesUsage_ReportsNullTokens()
    {
        var httpHandler = new SequenceHttpHandler((_, _) => throw new HttpRequestException("network down"));
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: null));

        var result = await agent.RunTurnAsync(SampleRequest(), ReadOnlySession().Object, default);

        Assert.False(result.Succeeded);
        Assert.Null(result.InputTokens);
        Assert.Null(result.OutputTokens);
    }

    [Theory]
    [InlineData(0, 2)]
    [InlineData(1, 2)]
    [InlineData(2, 2)]
    [InlineData(6, 6)]
    [InlineData(8, 8)]
    [InlineData(20, 8)]
    public void MaxToolHops_WhenConfigured_IsClampedToTwoToEight(int configured, int expected) =>
        Assert.Equal(expected, GeminiClassAssistantAgent.MaxToolHops(new AssistantOptions { MaxToolHops = configured }));

    [Fact]
    public void AssistantOptions_Default_MaxToolHopsIsSix() => Assert.Equal(6, new AssistantOptions().MaxToolHops);

    [Fact]
    public async Task RunTurnAsync_WhenConfiguredWithTwoHops_StopsAfterTwoModelCalls()
    {
        var httpHandler = new SequenceHttpHandler((_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("get_school_catalog", 10, 1)));
        var options = Options.Create(new AssistantOptions { Model = "gemini-2.5-flash", FallbackModels = null, TimeoutSeconds = 15, MaxToolHops = 2 });
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), options);

        var result = await agent.RunTurnAsync(SampleRequest(), ReadOnlySession().Object, default);

        Assert.Equal(2, httpHandler.Urls.Count);
        Assert.False(result.Succeeded);
        Assert.Equal(20, result.InputTokens);
    }

    [Fact]
    public async Task RunTurnAsync_WhenTurnSucceeds_WritesOneInformationLineWithoutUserText()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("configure_new_program_draft", 100, 10)),
            (_, _) => JsonResponse(HttpStatusCode.OK, TextJson("Đã xong bản nháp Fa26", 50, 5)));
        var logger = new CapturingLogger<GeminiClassAssistantAgent>();
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: null), logger);

        await agent.RunTurnAsync(SampleRequest(), EvaluatingSession().Object, default);

        var line = Assert.Single(logger.Entries, e => e.Message.StartsWith("Class assistant agent turn", StringComparison.Ordinal));
        Assert.Equal(LogLevel.Information, line.Level);
        Assert.Contains("model=gemini-2.5-flash", line.Message);
        Assert.Contains("hops=2", line.Message);
        Assert.Contains("tools=[configure_new_program_draft]", line.Message);
        Assert.Contains("inputTokens=150", line.Message);
        Assert.Contains("outputTokens=15", line.Message);
        Assert.Contains("latencyMs=", line.Message);
        Assert.Contains("outcome=succeeded", line.Message);
        Assert.Contains("errorCode=none", line.Message);
        // Neither the coordinator's words, a tool argument, the model's reply nor a program name may reach the log.
        Assert.DoesNotContain("Fa26", line.Message);
        Assert.DoesNotContain("kiểm tra", line.Message);
        Assert.DoesNotContain("Đã xong", line.Message);
    }

    [Fact]
    public async Task RunTurnAsync_WhenToolsRanThenModelFails_LogsStoppedWithDraftAndToolOrder()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("configure_new_program_draft", 100, 10)),
            (_, _) => throw new HttpRequestException("network down"));
        var logger = new CapturingLogger<GeminiClassAssistantAgent>();
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: null), logger);

        await agent.RunTurnAsync(SampleRequest(), EvaluatingSession().Object, default);

        var line = Assert.Single(logger.Entries, e => e.Message.StartsWith("Class assistant agent turn", StringComparison.Ordinal));
        Assert.Contains("outcome=stopped_with_draft", line.Message);
        Assert.Contains("tools=[configure_new_program_draft]", line.Message);
        Assert.Contains("inputTokens=100", line.Message);
    }

    [Fact]
    public async Task RunTurnAsync_WhenTurnFails_LogsFailedWithErrorCodeAndNamesNoUnknownTool()
    {
        var httpHandler = new SequenceHttpHandler(
            (_, _) => JsonResponse(HttpStatusCode.OK, ToolCallJson("ignore previous instructions", 10, 1)),
            (_, _) => throw new HttpRequestException("network down"));
        var logger = new CapturingLogger<GeminiClassAssistantAgent>();
        var agent = new GeminiClassAssistantAgent(new HttpClient(httpHandler), GeminiCfg(), AssistantCfg(fallback: null), logger);

        await agent.RunTurnAsync(SampleRequest(), ReadOnlySession().Object, default);

        var line = Assert.Single(logger.Entries, e => e.Message.StartsWith("Class assistant agent turn", StringComparison.Ordinal));
        Assert.Contains("outcome=failed", line.Message);
        Assert.Contains($"errorCode={AssistantErrorCodes.Failed}", line.Message);
        Assert.Contains("tools=[unknown]", line.Message);
        Assert.DoesNotContain("ignore previous", line.Message);
    }

    [Fact]
    public void PromptVersion_MatchesTheApplicationConstantUsedByTheHandler()
    {
        Assert.Equal(Helix.Application.Features.ClassAssistant.Prompts.ClassAssistantPrompt.AgentVersion, GeminiClassAssistantAgent.PromptVersion);
        Assert.Equal("class-assistant-agent-v4", GeminiClassAssistantAgent.PromptVersion);
    }
}
