using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.Infrastructure.Services.AiUsage;
using Helix.UnitTests.Features.AiPractice;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;

namespace Helix.UnitTests.Services.AiUsage;

/// <summary>
/// Each wrapped AI operation records exactly one content-free event. The services run over the real
/// <see cref="AiUsageHttpHandler"/> and tracker with a stub transport, so the requests and tokens are the real counts.
/// </summary>
public class AiUsageInstrumentationTests
{
    private sealed class StubHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            respond(request, cancellationToken);
    }

    private static HttpClient Client(AiUsageTestKit kit, Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond,
        bool readGeminiUsage = true)
    {
        var user = new Mock<ICurrentUserService>();
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(AiUsageTestKit.FixedNow);
        var handler = new AiUsageHttpHandler(null, readGeminiUsage, kit.Queue, user.Object, clock.Object,
            NullLogger<AiUsageHttpHandler>.Instance) { InnerHandler = new StubHandler(respond) };
        return new HttpClient(handler);
    }

    private static HttpClient Client(AiUsageTestKit kit, Func<HttpRequestMessage, HttpResponseMessage> respond) =>
        Client(kit, (request, _) => Task.FromResult(respond(request)));

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static string Wrap(string text, string usage = """{"promptTokenCount":100,"candidatesTokenCount":50,"thoughtsTokenCount":20}""") =>
        JsonSerializer.Serialize(new { candidates = new[] { new { finishReason = "STOP", content = new { parts = new[] { new { text } } } } } })
            .TrimEnd('}') + $",\"usageMetadata\":{usage}}}";

    private static AdaptivePlacementResult PlacementResult() =>
        new(1, 2, DateTimeOffset.UnixEpoch, "Completed", "Done", "Estimated", "A2", 1, 2, "v3", []);

    [Fact]
    public async Task PlacementFeedback_Success_RecordsSucceededEventWithTokens()
    {
        var kit = new AiUsageTestKit();
        var content = """{"summary":"A useful starting point.","strengths":["Correct verb agreement."],"practiceSuggestions":["Practise plural subjects."],"evidence":[{"itemId":1,"observation":"The selected verb agrees with the subject."}]}""";
        var generator = new GeminiPlacementFeedbackGenerator(
            Client(kit, _ => Json(Wrap(content))), Options.Create(new GeminiOptions { ApiKey = "k", Model = "gemini-test" }), kit.Tracker);
        PlacementReviewItem[] questions =
        [
            new(1, 1, "Grammar", "Choose a verb.", "SingleChoice", "A1", [new("A", "is"), new("B", "are")], ["A"], ["A"],
                JsonSerializer.Deserialize<JsonElement>("{}"), 1, 1, null, false, null)
        ];

        var result = await generator.GenerateAsync(PlacementResult(), questions, "en", default);

        Assert.NotNull(result.Content);
        var usage = kit.Single();
        Assert.Equal(AiFeature.PlacementFeedback, usage.Feature);
        Assert.Equal(AiUsageOutcome.Succeeded, usage.Outcome);
        Assert.Null(usage.ErrorCode);
        Assert.Equal("gemini-test", usage.Model);
        Assert.Equal(1, usage.Requests);
        Assert.Equal(100, usage.InputTokens);
        Assert.Equal(50, usage.OutputTokens);
        Assert.Equal(20, usage.ThinkingTokens);
    }

    [Fact]
    public async Task CatalogGenerator_ProviderRateLimited_RecordsFailedRateLimited()
    {
        var kit = new AiUsageTestKit();
        var client = Client(kit, _ => Json("""{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Too many requests per minute"}}""",
            HttpStatusCode.TooManyRequests));
        var generator = new GeminiCatalogQuestionGenerator(client,
            Options.Create(new GeminiOptions { ApiKey = "k", Model = "m1", FallbackModels = "m2,m3", TransientRetryCount = 0 }), kit.Tracker);
        var request = new CatalogGenerationRequest("GenerateQuestions", ["Grammar"], ["A2"], 3, "",
            new CatalogLookupDto([new(6, "Grammar", "Grammar", "Question")]),
            [new CatalogGenerationSource(1, 1, "Document text", "Some source text.")]);

        var result = await generator.GenerateAsync(request, default);

        Assert.NotNull(result.ErrorCode);
        var usage = kit.Single();
        Assert.Equal(AiFeature.CatalogGeneration, usage.Feature);
        Assert.Equal(AiUsageOutcome.Failed, usage.Outcome);
        Assert.Equal("AI_RATE_LIMITED", usage.ErrorCode);
        Assert.Equal(3, usage.Requests); // one per model tried
        Assert.True(usage.UsedFallbackModel);
    }

    [Fact]
    public async Task CatalogReviewer_ConcurrentBatches_RecordsOneEventWithAllRequests()
    {
        var kit = new AiUsageTestKit();
        var ids = new Regex("\"questionId\":(\\d+)");
        var client = Client(kit, async (request, ct) =>
        {
            await Task.Delay(15, ct); // let the batches overlap
            using var sent = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
            var prompt = sent.RootElement.GetProperty("contents")[0].GetProperty("parts")[0].GetProperty("text").GetString()!;
            var found = ids.Matches(prompt[prompt.LastIndexOf("DATA:", StringComparison.Ordinal)..]).Select(m => long.Parse(m.Groups[1].Value)).Distinct().ToArray();
            var critique = prompt.Contains("blindSolution", StringComparison.Ordinal);
            var text = critique
                ? JsonSerializer.Serialize(new
                {
                    checks = found.Select(id => new { questionId = id, explanationSupported = true, problem = "", classificationSupported = true, classificationProblem = "" })
                })
                : JsonSerializer.Serialize(new
                {
                    solutions = found.Select(id => new { questionId = id, answerOptionKeys = new[] { "A" }, ambiguous = false, evidenceQuote = (string?)null, rationale = "Grammar rule.", suggestedCefr = "A2" })
                });
            return Json(Wrap(text, """{"promptTokenCount":10,"candidatesTokenCount":5}"""));
        });
        var reviewer = new GeminiCatalogReviewer(client,
            Options.Create(new GeminiOptions { ApiKey = "k", Model = "gemini-test", ReviewConcurrency = 4 }), null, kit.Tracker);
        var questions = Enumerable.Range(1, 20).Select(id => new CatalogReviewQuestion(id, $"Question {id}", "Grammar", "A2",
            [new("A", "yes"), new("B", "no")], ["A"], "Because.", null)).ToArray();

        var result = await reviewer.ReviewAsync(questions);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        var usage = kit.Single();
        Assert.Equal(AiFeature.CatalogReview, usage.Feature);
        Assert.Equal(AiUsageOutcome.Succeeded, usage.Outcome);
        Assert.Equal(6, usage.Requests); // 3 batches of at most 8, two requests each
        Assert.Equal(60, usage.InputTokens);
        Assert.Equal(30, usage.OutputTokens);
    }

    private const string StreamedTurnJson =
        """{"studentTranscript":"I go to \"Big C\" yesterday","completedObjectives":[1],"aiReplyText":"Oh, you went to Big C? Was it busy?","suggestedReplies":["I bought milk","Just snacks"],"feedback":{"detectedLanguage":"en","correctedSentence":"I went to Big C yesterday.","grammarNote":"Past tense: go -> went"}}""";

    [Fact]
    public async Task PracticeTurn_HedgedStream_RecordsOneEventTokensOnce()
    {
        var kit = new AiUsageTestKit();
        var attempts = 0;
        var chunk = """{"candidates":[{"content":{"parts":[{"text":""" + JsonSerializer.Serialize(StreamedTurnJson)
            + """}]}}],"usageMetadata":{"promptTokenCount":1500,"candidatesTokenCount":90}}""";
        var client = Client(kit, async (_, ct) =>
        {
            if (Interlocked.Increment(ref attempts) == 1)
                await Task.Delay(Timeout.Infinite, ct); // never answers in time; cancelled once the hedge wins
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("data: " + chunk + "\r\n\r\n", Encoding.UTF8, "text/event-stream")
            };
        });
        var service = new GeminiPersonalizationService(client,
            Options.Create(new GeminiOptions { ApiKey = "k", Model = "gemini-test", TurnHedgeDelaySeconds = 1 }),
            NullLogger<GeminiPersonalizationService>.Instance, kit.Tracker);
        var context = new AiRoleplayPromptContext("B1", "School Chat", "Friendly Buddy", "Speaking", ["Improve Fluency"], ["Past Tense"],
            new List<(string Role, string Content)>());

        var result = await service.EvaluateAndReplyTurnAsync(context, "x", null, null, (_, _) => Task.CompletedTask);

        Assert.Equal("Oh, you went to Big C? Was it busy?", result.AiReplyText);
        var usage = kit.Single();
        Assert.Equal(AiFeature.PracticeConversation, usage.Feature);
        Assert.Equal(AiUsageOutcome.Succeeded, usage.Outcome);
        Assert.Equal(2, usage.Requests);
        Assert.Equal(1500, usage.InputTokens);
        Assert.Equal(90, usage.OutputTokens);
    }

    [Fact]
    public async Task QuestionExplanation_NonStreaming_TokensFromHandlerOnly()
    {
        var kit = new AiUsageTestKit();
        var explanation = """{"explanation":"Option A is correct because of rule Y.","incorrectOptionExplanations":{"B":"B is incorrect."},"relatedKnowledge":"Past Simple","commonMisconceptions":"Confusing did with done"}""";
        var service = new GeminiPersonalizationService(
            Client(kit, _ => Json(Wrap(explanation, """{"promptTokenCount":120,"candidatesTokenCount":40,"thoughtsTokenCount":7}"""))),
            Options.Create(new GeminiOptions { ApiKey = "k" }), NullLogger<GeminiPersonalizationService>.Instance, kit.Tracker);

        var result = await service.GenerateQuestionExplanationAsync("SingleChoice", "Choose the correct sentence.", "In 1999...",
            [new("A", "Option A text"), new("B", "Option B text")], ["A"], "Grammar", null, "vi");

        Assert.Equal("Option A is correct because of rule Y.", result.Explanation);
        var usage = kit.Single();
        Assert.Equal(AiFeature.QuestionExplanation, usage.Feature);
        Assert.Equal(AiUsageOutcome.Succeeded, usage.Outcome);
        Assert.Equal(1, usage.Requests);
        Assert.Equal(120, usage.InputTokens);
        Assert.Equal(40, usage.OutputTokens);
        Assert.Equal(7, usage.ThinkingTokens);
    }

    [Fact]
    public async Task PronunciationAssess_ServiceReturnsNull_RecordsFailed()
    {
        var kit = new AiUsageTestKit();
        var service = new PronunciationAssessmentService(
            Client(kit, (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)), false).WithBase("http://localhost:5051/"),
            Options.Create(new PronunciationServiceOptions()),
            PronunciationServiceCircuitTests.Create(new TestClock()),
            NullLogger<PronunciationAssessmentService>.Instance,
            kit.Tracker);

        var result = await service.AssessAsync(Enumerable.Repeat((byte)1, 2000).ToArray(), "a.webm", "audio/webm", "hello");

        Assert.Null(result);
        var usage = kit.Single();
        Assert.Equal(AiFeature.PronunciationScoring, usage.Feature);
        Assert.Equal(AiUsageOutcome.Failed, usage.Outcome);
        Assert.Equal(1, usage.Requests);
    }

    [Fact]
    public async Task ExistingConstructorWithoutTracker_StillWorks()
    {
        var generator = new GeminiPlacementFeedbackGenerator(new HttpClient(), Options.Create(new GeminiOptions { ApiKey = "" }));

        var result = await generator.GenerateAsync(PlacementResult(), [], "en", default);

        Assert.Null(result.Content);
        Assert.Equal("ADAPTIVE_AI_NOT_CONFIGURED", result.ErrorCode);
    }
}

internal static class AiUsageInstrumentationClientExtensions
{
    /// <summary>Gives a client built over the usage handler a base address (the handler chain is already set).</summary>
    public static HttpClient WithBase(this HttpClient client, string baseAddress)
    {
        client.BaseAddress = new Uri(baseAddress);
        return client;
    }
}
