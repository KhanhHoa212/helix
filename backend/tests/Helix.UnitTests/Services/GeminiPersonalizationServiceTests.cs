using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace Helix.UnitTests.Services;

public class GeminiPersonalizationServiceTests
{
    private static readonly AiRoleplayPromptContext SampleContext = new(
        CefrLevel: "B1",
        ScenarioTitle: "School Chat",
        AiRole: "Friendly Buddy",
        WeakSkillName: "Speaking",
        LearningGoals: new[] { "Improve Fluency" },
        ActiveWeaknesses: new[] { "Past Tense" },
        RecentTurns: new List<(string Role, string Content)>());

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_MissingApiKey_ThrowsConflictException()
    {
        var options = Options.Create(new GeminiOptions { ApiKey = "" });
        var httpClient = new HttpClient();
        var service = new GeminiPersonalizationService(httpClient, options, NullLogger<GeminiPersonalizationService>.Instance);

        await Assert.ThrowsAsync<ConflictException>(() =>
            service.EvaluateAndReplyTurnAsync(SampleContext, "Hello", null, null));
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_SuccessfulResponse_ReturnsParsedResult()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "{\"studentTranscript\":\"Hello teacher\",\"feedback\":{\"score\":85,\"grammarNote\":\"Good job\",\"pronunciationNote\":\"Clear\",\"correctedSentence\":\"Hello teacher!\"},\"aiReplyText\":\"Hi! How are you today?\",\"suggestedReplies\":[\"I am good\",\"Not bad\"]}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        var handler = new TestHttpMessageHandler(req =>
        {
            Assert.Contains("models/gemini-2.5-flash:generateContent", req.RequestUri!.ToString());
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
            };
        });

        var options = Options.Create(new GeminiOptions
        {
            ApiKey = "test-key",
            Model = "gemini-2.5-flash"
        });

        var client = new HttpClient(handler);
        var service = new GeminiPersonalizationService(client, options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hello teacher", null, null);

        Assert.NotNull(result);
        Assert.Equal("Hello teacher", result.StudentTranscript);
        Assert.Equal("Hi! How are you today?", result.AiReplyText);
        Assert.Equal(85, result.Feedback.Score);
        Assert.Equal(2, result.SuggestedReplies.Count);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_UsesTemperatureZero_AndAsksForAnUnclearPhrase()
    {
        var jsonResponse = """
        {"candidates":[{"content":{"parts":[{"text":"{\"studentTranscript\":\"Hello\",\"feedback\":{\"score\":85,\"detectedLanguage\":\"en\"},\"aiReplyText\":\"Hi!\",\"suggestedReplies\":[\"Hi\",\"Hello\"]}"}]}}]}
        """;
        string? body = null;
        var handler = new TestHttpMessageHandler(req =>
        {
            body = req.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json") };
        });
        var options = Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hello", null, null);

        using var json = System.Text.Json.JsonDocument.Parse(body!);
        // The same audio must give the same transcript, or grammar notes and GOP scores drift between tries.
        Assert.Equal(0, json.RootElement.GetProperty("generationConfig").GetProperty("temperature").GetDouble());
        var prompt = json.RootElement.GetProperty("system_instruction").GetProperty("parts")[0].GetProperty("text").GetString()!;
        Assert.Contains("unclearPhrase", prompt);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_KnowsHowToHandleStuckAndInappropriateTalk_AndTellsAStuckStudentApart()
    {
        var jsonResponse = """
        {"candidates":[{"content":{"parts":[{"text":"{\"studentTranscript\":\"Hello\",\"feedback\":{\"detectedLanguage\":\"en\"},\"aiReplyText\":\"Hi!\",\"suggestedReplies\":[\"Hi\"]}"}]}}]}
        """;
        string? body = null;
        var handler = new TestHttpMessageHandler(req =>
        {
            body = req.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json") };
        });
        var options = Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        await service.EvaluateAndReplyTurnAsync(SampleContext with { StuckTurns = 3 }, "Hello", null, null);

        Assert.Contains("SUGGESTED REPLIES", body!);
        Assert.Contains("different directions", body!);
        Assert.Contains("feedback.inappropriate", body!);
        Assert.Contains("stuck", body!);
        Assert.Contains("3 turns in a row", body!);
        Assert.Contains("\"inappropriate\"", body!);

        body = null;
        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hello", null, null);
        Assert.DoesNotContain("turns in a row", body!);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_UnclearPhrase_DropsAnyGuessedCorrectedSentence()
    {
        var jsonResponse = """
        {"candidates":[{"content":{"parts":[{"text":"{\"studentTranscript\":\"Please send a y place\",\"feedback\":{\"score\":70,\"detectedLanguage\":\"en\",\"unclearPhrase\":\"a y place\",\"correctedSentence\":\"Please send a pizza\",\"grammarNote\":\"Part sounded unclear\"},\"aiReplyText\":\"Sorry, a what?\",\"suggestedReplies\":[\"Plates\",\"Pizza\"]}"}]}}]}
        """;
        var handler = new TestHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
        });
        var options = Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "x", null, null);

        Assert.Equal("a y place", result.Feedback.UnclearPhrase);
        Assert.Null(result.Feedback.CorrectedSentence); // a guessed sentence would become a Fix it target
        Assert.Equal("Part sounded unclear", result.Feedback.GrammarNote);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_Temporary503Spike_RetriesAndSucceeds()
    {
        var attempts = 0;
        var handler = new TestHttpMessageHandler(req =>
        {
            attempts++;
            if (attempts == 1)
            {
                return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
                {
                    Content = new StringContent("{\"error\":{\"message\":\"High demand\"}}", Encoding.UTF8, "application/json")
                };
            }

            var jsonResponse = """
            {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": "{\"studentTranscript\":\"Hi\",\"feedback\":{\"score\":90,\"grammarNote\":\"Good\",\"pronunciationNote\":\"Good\",\"correctedSentence\":\"Hi!\"},\"aiReplyText\":\"Hello!\",\"suggestedReplies\":[\"A\",\"B\"]}"
                                }
                            ]
                        }
                    }
                ]
            }
            """;

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
            };
        });

        var options = Options.Create(new GeminiOptions
        {
            ApiKey = "test-key",
            Model = "gemini-2.5-flash"
        });

        var client = new HttpClient(handler);
        var service = new GeminiPersonalizationService(client, options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.NotNull(result);
        Assert.Equal("Hello!", result.AiReplyText);
        Assert.Equal(2, attempts);
    }

    private const string OkTurnResponse = """
    {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": "{\"studentTranscript\":\"Hi\",\"feedback\":{\"score\":90,\"grammarNote\":\"Good\",\"correctedSentence\":\"Hi!\"},\"aiReplyText\":\"Hello!\",\"suggestedReplies\":[\"A\",\"B\"]}"
                        }
                    ]
                }
            }
        ]
    }
    """;

    private static HttpResponseMessage Json(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static GeminiPersonalizationService CreateService(HttpMessageHandler handler, GeminiOptions? options = null) =>
        new(
            new HttpClient(handler),
            Options.Create(options ?? new GeminiOptions { ApiKey = "test-key", Model = "gemini-3.1-flash-lite" }),
            NullLogger<GeminiPersonalizationService>.Instance);

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_PerMinuteRateLimit_RetriesOnceThenReturnsRateLimitedError()
    {
        var attempts = 0;
        var service = CreateService(new TestHttpMessageHandler(_ =>
        {
            attempts++;
            return Json(HttpStatusCode.TooManyRequests, "{\"error\":{\"code\":429,\"status\":\"RESOURCE_EXHAUSTED\",\"message\":\"Resource exhausted\"}}");
        }));

        var ex = await Assert.ThrowsAsync<AiQuotaExceededException>(() =>
            service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null));

        Assert.Equal(AiQuotaExceededException.RateLimitCode, ex.Code);
        Assert.Equal(2, attempts);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_DailyQuotaExhausted_DoesNotRetryAndReturnsDailyQuotaError()
    {
        const string body = """
        {"error":{"code":429,"message":"You exceeded your current quota.","status":"RESOURCE_EXHAUSTED",
          "details":[
            {"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier","quotaValue":"20"}]},
            {"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"33s"}]}}
        """;
        var attempts = 0;
        var service = CreateService(new TestHttpMessageHandler(_ =>
        {
            attempts++;
            return Json(HttpStatusCode.TooManyRequests, body);
        }));

        var ex = await Assert.ThrowsAsync<AiQuotaExceededException>(() =>
            service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null));

        Assert.Equal(AiQuotaExceededException.DailyQuotaCode, ex.Code);
        Assert.Contains("ngày mai", ex.Message);
        Assert.Equal(1, attempts);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_RateLimitWithLongRetryDelay_DoesNotWaitOrRetry()
    {
        var attempts = 0;
        var service = CreateService(new TestHttpMessageHandler(_ =>
        {
            attempts++;
            return Json(HttpStatusCode.TooManyRequests,
                "{\"error\":{\"status\":\"RESOURCE_EXHAUSTED\",\"details\":[{\"retryDelay\":\"40s\"}]}}");
        }));

        var ex = await Assert.ThrowsAsync<AiQuotaExceededException>(() =>
            service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null));

        Assert.Equal(AiQuotaExceededException.RateLimitCode, ex.Code);
        Assert.Equal(1, attempts);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_HungAttempt_IsCutByTurnTimeoutAndRetried()
    {
        var attempts = 0;
        var handler = new DelegatingTestHandler(async (_, ct) =>
        {
            attempts++;
            if (attempts == 1)
                await Task.Delay(TimeSpan.FromSeconds(30), ct); // hangs until the turn timeout cancels it
            return Json(HttpStatusCode.OK, OkTurnResponse);
        });
        var service = CreateService(handler, new GeminiOptions
        {
            ApiKey = "test-key",
            Model = "gemini-3.1-flash-lite",
            TurnTimeoutSeconds = 1
        });

        var started = DateTime.UtcNow;
        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.Equal("Hello!", result.AiReplyText);
        Assert.Equal(2, attempts);
        Assert.InRange(DateTime.UtcNow - started, TimeSpan.FromMilliseconds(800), TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task Calls_UseFastModelForTurnsAndAnalysisModelForReports()
    {
        var urls = new List<string>();
        var service = CreateService(
            new TestHttpMessageHandler(req =>
            {
                urls.Add(req.RequestUri!.ToString());
                return req.RequestUri!.ToString().Contains("analysis-model")
                    ? Json(HttpStatusCode.OK, PracticeReplies.Usable)
                    : Json(HttpStatusCode.OK, OkTurnResponse);
            }),
            new GeminiOptions { ApiKey = "test-key", Model = "default-model", FastModel = "fast-model", AnalysisModel = "analysis-model" });

        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);
        await service.GenerateMistakeWorkoutAsync(
            new StudentAiContextSummaryDto("B1", "Intermediate", ["Grammar"], ["Laptop"], null, null, ["Past Tense"], null),
            "adaptive_mix", []);

        Assert.Contains("models/fast-model:generateContent", urls[0]);
        Assert.Contains("models/analysis-model:generateContent", urls[1]);
    }

    [Theory]
    [InlineData("gemini-2.5-flash", "thinkingBudget")]
    [InlineData("gemini-flash-lite-latest", "thinkingBudget")]
    [InlineData("gemini-3.1-flash-lite", "thinkingLevel")]
    [InlineData("gemini-3.5-flash-lite", "thinkingLevel")]
    public async Task EvaluateAndReplyTurnAsync_AnyFastModel_TurnsThinkingOffTheWayTheModelAccepts(string model, string expectedProperty)
    {
        string? body = null;
        var service = CreateService(
            new TestHttpMessageHandler(req =>
            {
                body = req.Content!.ReadAsStringAsync().Result;
                return Json(HttpStatusCode.OK, OkTurnResponse);
            }),
            new GeminiOptions { ApiKey = "test-key", FastModel = model });

        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        AssertThinkingConfig(body!, expectedProperty);
    }

    [Theory]
    [InlineData("gemini-2.5-flash", "thinkingBudget")]
    [InlineData("gemini-3.5-flash-lite", "thinkingLevel")]
    public async Task GenerateMistakeWorkoutAsync_AnalysisModel_TurnsThinkingOffTheWayTheModelAccepts(string model, string expectedProperty)
    {
        string? body = null;
        var service = CreateService(
            new TestHttpMessageHandler(req =>
            {
                body = req.Content!.ReadAsStringAsync().Result;
                return Json(HttpStatusCode.OK, PracticeReplies.Usable);
            }),
            new GeminiOptions { ApiKey = "test-key", AnalysisModel = model });

        await service.GenerateMistakeWorkoutAsync(
            new StudentAiContextSummaryDto("B1", "Intermediate", ["Grammar"], ["Laptop"], null, null, ["Past Tense"], null),
            "adaptive_mix", []);

        AssertThinkingConfig(body!, expectedProperty);
    }

    [Theory]
    [InlineData("gemini-2.5-flash", "thinkingBudget")]
    [InlineData("gemini-3.1-flash-lite", "thinkingLevel")]
    [InlineData("gemini-3.5-flash-lite", "thinkingLevel")]
    [InlineData("gemini-flash-lite-latest", null)]
    public async Task AnalyzeEssaySubmissionAsync_FeedbackModel_SendsMatchingThinkingConfig(string model, string? expectedProperty)
    {
        string? body = null;
        var essayResponse = """{"candidates":[{"content":{"parts":[{"text":"{\"suggestedPoints\":5,\"evaluationSummary\":\"ok\",\"grammarIssues\":[],\"vocabularyNotes\":[],\"strengths\":[\"a\"],\"improvements\":[\"b\"],\"contentAnalysis\":\"c\"}"}]}}]}""";
        var service = CreateService(
            new TestHttpMessageHandler(req =>
            {
                body = req.Content!.ReadAsStringAsync().Result;
                return Json(HttpStatusCode.OK, essayResponse);
            }),
            new GeminiOptions { ApiKey = "test-key", FeedbackModel = model });

        await service.AnalyzeEssaySubmissionAsync("Prompt", "", "Answer text", 10m, "Writing", "Rubric", ["Point"], "vi");

        AssertThinkingConfig(body!, expectedProperty);
    }

    private static void AssertThinkingConfig(string body, string? expectedProperty)
    {
        using var doc = JsonDocument.Parse(body);
        var config = doc.RootElement.GetProperty("generationConfig");
        Assert.True(config.TryGetProperty("temperature", out _));
        Assert.True(config.TryGetProperty("responseSchema", out _));
        Assert.Equal("application/json", config.GetProperty("responseMimeType").GetString());

        if (expectedProperty is null)
        {
            Assert.False(config.TryGetProperty("thinkingConfig", out _));
            return;
        }

        var thinking = config.GetProperty("thinkingConfig");
        Assert.True(thinking.TryGetProperty(expectedProperty, out var value));
        Assert.Single(thinking.EnumerateObject());
        if (expectedProperty == "thinkingBudget")
            Assert.Equal(0, value.GetInt32());
        else
            Assert.Equal("minimal", value.GetString());
    }

    [Fact]
    public void Options_WithoutRoleModels_FallBackToDefaultModel()
    {
        var options = new GeminiOptions { Model = "gemini-3.1-flash-lite" };
        Assert.Equal("gemini-3.1-flash-lite", options.FastModel);
        Assert.Equal("gemini-3.1-flash-lite", options.AnalysisModel);
    }

    /// <summary>An SSE body whose chunks split the JSON answer in awkward places (inside strings, after escapes).</summary>
    private static string SseBody(string json, params int[] cuts)
    {
        var pieces = new List<string>();
        var start = 0;
        foreach (var cut in cuts.Append(json.Length))
        {
            pieces.Add(json[start..cut]);
            start = cut;
        }

        var sb = new StringBuilder();
        for (var i = 0; i < pieces.Count; i++)
        {
            var usage = i == pieces.Count - 1
                ? ""","usageMetadata":{"promptTokenCount":1500,"cachedContentTokenCount":1200,"candidatesTokenCount":90,"promptTokensDetails":[{"modality":"TEXT","tokenCount":1300},{"modality":"AUDIO","tokenCount":200}]}"""
                : "";
            var chunk = """{"candidates":[{"content":{"parts":[{"text":""" + JsonSerializer.Serialize(pieces[i]) + "}]}}]" + usage + "}";
            sb.Append("data: ").Append(chunk).Append("\r\n\r\n");
        }
        return sb.ToString();
    }

    private const string StreamedTurnJson =
        """{"studentTranscript":"I go to \"Big C\" yesterday","completedObjectives":[1],"aiReplyText":"Oh, you went to Big C? What did you buy?","suggestedReplies":["I bought milk","Just snacks"],"feedback":{"detectedLanguage":"en","correctedSentence":"I went to Big C yesterday.","grammarNote":"Past tense: go -> went"}}""";

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_WithReplyCallback_StreamsAndHandsOverTheReplyBeforeTheFeedback()
    {
        string? url = null;
        var json = StreamedTurnJson;
        var replyEnd = json.IndexOf("\",\"suggestedReplies\"", StringComparison.Ordinal);
        var service = CreateService(new TestHttpMessageHandler(req =>
        {
            url = req.RequestUri!.ToString();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                // Cuts: inside the escaped quote of the transcript, one char before the reply closes, after it.
                Content = new StringContent(SseBody(json, 30, replyEnd, replyEnd + 1, json.Length - 20), Encoding.UTF8, "text/event-stream")
            };
        }));

        var previews = new List<(AiTurnPreviewDto Preview, bool FeedbackAlreadyReceived)>();
        var result = await service.EvaluateAndReplyTurnAsync(
            SampleContext, "x", null, null,
            (preview, _) =>
            {
                previews.Add((preview, false));
                return Task.CompletedTask;
            });

        Assert.Contains(":streamGenerateContent?alt=sse", url);
        var single = Assert.Single(previews);
        Assert.Equal("I go to \"Big C\" yesterday", single.Preview.StudentTranscript);
        Assert.Equal("Oh, you went to Big C? What did you buy?", single.Preview.AiReplyText);
        Assert.Equal("I went to Big C yesterday.", result.Feedback.CorrectedSentence);
        Assert.Equal([1], result.CompletedObjectives);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_SlowFirstAttempt_IsBeatenByAHedgedSecondAttempt()
    {
        var attempts = 0;
        var firstCancelled = false;
        var handler = new DelegatingTestHandler(async (_, ct) =>
        {
            var attempt = Interlocked.Increment(ref attempts);
            if (attempt == 1)
            {
                try
                {
                    await Task.Delay(TimeSpan.FromSeconds(15), ct);
                }
                catch (OperationCanceledException)
                {
                    firstCancelled = true;
                    throw;
                }
            }
            return Json(HttpStatusCode.OK, OkTurnResponse);
        });
        var service = CreateService(handler, new GeminiOptions
        {
            ApiKey = "test-key",
            Model = "gemini-3.1-flash-lite",
            TurnTimeoutSeconds = 20,
            TurnHedgeDelaySeconds = 1
        });

        var started = DateTime.UtcNow;
        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.Equal("Hello!", result.AiReplyText);
        Assert.Equal(2, attempts);
        Assert.InRange(DateTime.UtcNow - started, TimeSpan.FromMilliseconds(800), TimeSpan.FromSeconds(8));
        await Task.Delay(200);
        Assert.True(firstCancelled); // the losing request is not left running
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_HedgedAttempts_OnlyTheFirstToStreamItsReplyIsUsed()
    {
        var attempts = 0;
        var secondJson = StreamedTurnJson.Replace("What did you buy?", "Was it busy?");
        var handler = new DelegatingTestHandler(async (_, ct) =>
        {
            var attempt = Interlocked.Increment(ref attempts);
            if (attempt == 1)
                await Task.Delay(TimeSpan.FromSeconds(15), ct); // never answers in time
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(SseBody(secondJson, 40), Encoding.UTF8, "text/event-stream")
            };
        });
        var service = CreateService(handler, new GeminiOptions
        {
            ApiKey = "test-key",
            Model = "gemini-3.1-flash-lite",
            TurnHedgeDelaySeconds = 1
        });

        var spoken = new List<string>();
        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "x", null, null, (p, _) =>
        {
            spoken.Add(p.AiReplyText);
            return Task.CompletedTask;
        });

        Assert.Equal(["Oh, you went to Big C? Was it busy?"], spoken);
        Assert.Equal(spoken[0], result.AiReplyText);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_OverloadedModel_IsRetriedAtOnceOnTheFallbackModel()
    {
        var urls = new List<string>();
        var service = CreateService(
            new TestHttpMessageHandler(req =>
            {
                urls.Add(req.RequestUri!.ToString());
                return req.RequestUri!.ToString().Contains("models/busy-model:")
                    ? Json(HttpStatusCode.ServiceUnavailable, "{\"error\":{\"message\":\"High demand\"}}")
                    : Json(HttpStatusCode.OK, OkTurnResponse);
            }),
            new GeminiOptions { ApiKey = "test-key", Model = "busy-model", TurnFallbackModel = "spare-model" });

        var started = DateTime.UtcNow;
        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.Equal("Hello!", result.AiReplyText);
        Assert.Equal(2, urls.Count);
        Assert.Contains("models/busy-model:", urls[0]);
        Assert.Contains("models/spare-model:", urls[1]);
        Assert.True(DateTime.UtcNow - started < TimeSpan.FromMilliseconds(900)); // no 1 s back-off for another model
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_DailyQuotaOnTheFastModel_IsAnsweredByTheFallbackModel()
    {
        const string dailyQuota = """
        {"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}
        """;
        var attempts = 0;
        var service = CreateService(
            new TestHttpMessageHandler(req =>
            {
                attempts++;
                return req.RequestUri!.ToString().Contains("models/fast-model:")
                    ? Json(HttpStatusCode.TooManyRequests, dailyQuota)
                    : Json(HttpStatusCode.OK, OkTurnResponse);
            }),
            new GeminiOptions { ApiKey = "test-key", FastModel = "fast-model", TurnFallbackModel = "spare-model" });

        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.Equal("Hello!", result.AiReplyText);
        Assert.Equal(2, attempts);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_SystemPromptIsTheSameForEveryStudent_AndTheReplyComesBeforeTheFeedback()
    {
        var bodies = new List<string>();
        var service = CreateService(new TestHttpMessageHandler(req =>
        {
            bodies.Add(req.Content!.ReadAsStringAsync().GetAwaiter().GetResult());
            return Json(HttpStatusCode.OK, OkTurnResponse);
        }));
        var other = SampleContext with { CefrLevel = "A1", ScenarioTitle = "Coffee Shop", AiRole = "Barista", LearningGoals = ["Travel"] };

        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);
        await service.EvaluateAndReplyTurnAsync(other, "Hi", null, null);

        static JsonElement Root(string body) => JsonDocument.Parse(body).RootElement;
        string SystemPrompt(string body) =>
            Root(body).GetProperty("system_instruction").GetProperty("parts")[0].GetProperty("text").GetString()!;

        // Identical prefix for everyone: Gemini's implicit cache can serve it on every call.
        Assert.Equal(SystemPrompt(bodies[0]), SystemPrompt(bodies[1]));
        Assert.DoesNotContain("Coffee Shop", SystemPrompt(bodies[1]));
        var firstUserPart = Root(bodies[1]).GetProperty("contents")[0].GetProperty("parts")[0].GetProperty("text").GetString()!;
        Assert.Contains("Barista", firstUserPart);
        Assert.Contains("Coffee Shop", firstUserPart);

        var schema = Root(bodies[0]).GetProperty("generationConfig").GetProperty("responseSchema");
        var ordering = schema.GetProperty("propertyOrdering").EnumerateArray().Select(e => e.GetString()).ToList();
        Assert.True(ordering.IndexOf("aiReplyText") < ordering.IndexOf("feedback"));
        // The LLM no longer guesses a score: the turn score is the measured GOP score.
        Assert.False(schema.GetProperty("properties").GetProperty("feedback").GetProperty("properties").TryGetProperty("score", out _));
    }

    // Mistakes are recorded once, by topic, from the call report: a turn no longer writes a free-text weakness (plan, slice 2.3).
    [Fact]
    public async Task EvaluateAndReplyTurnAsync_DoesNotAskForAFreeTextWeakness()
    {
        string? body = null;
        var service = CreateService(new TestHttpMessageHandler(req =>
        {
            body = req.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return Json(HttpStatusCode.OK, OkTurnResponse);
        }));

        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        var schema = JsonDocument.Parse(body!).RootElement.GetProperty("generationConfig").GetProperty("responseSchema");
        Assert.False(schema.GetProperty("properties").TryGetProperty("detectedWeaknessToTrack", out _));
        Assert.DoesNotContain("detectedWeaknessToTrack", schema.GetProperty("propertyOrdering").EnumerateArray().Select(e => e.GetString()));
    }

    private sealed class DelegatingTestHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond)
        : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            respond(request, cancellationToken);
    }

    [Fact]
    public async Task GenerateMistakeWorkoutAsync_SuccessfulResponse_ReturnsQuestions()
    {
        var jsonResponse = PracticeReplies.Usable;

        var handler = new TestHttpMessageHandler(req =>
        {
            Assert.Contains("models/gemini-2.5-flash:generateContent", req.RequestUri!.ToString());
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
            };
        });

        var options = Options.Create(new GeminiOptions
        {
            ApiKey = "test-key",
            Model = "gemini-2.5-flash"
        });

        var client = new HttpClient(handler);
        var service = new GeminiPersonalizationService(client, options, NullLogger<GeminiPersonalizationService>.Instance);

        var summary = new StudentAiContextSummaryDto(
            EffectiveCefrLevel: "B1",
            EffectiveCourseLevel: "Intermediate",
            LearningGoals: new[] { "Grammar" },
            DeviceAvailability: new[] { "Laptop" },
            StrongestSkill: null,
            WeakestSkill: null,
            ActiveWeaknesses: new[] { "Past Tense" },
            LastMentorFeedback: null);

        var result = await service.GenerateMistakeWorkoutAsync(summary, "adaptive_mix", []);

        Assert.NotNull(result);
        Assert.Equal(5, result.Count);
        Assert.Equal("q_1", result[0].Id);
        Assert.Equal("Grammar", result[0].SkillAreaName);
    }

    [Theory]
    [InlineData("A1", "Beginner", true)]
    [InlineData("B1", "Intermediate", false)]
    public async Task GenerateMistakeWorkoutAsync_StatesALevelOnlyWhenItWasSet(string cefr, string course, bool unmeasured)
    {
        // The default "A1 / Beginner" was never measured; the prompt must not present it as the student's level.
        var jsonResponse = PracticeReplies.Usable;
        string? body = null;
        var handler = new TestHttpMessageHandler(req =>
        {
            body = req.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json") };
        });
        var options = Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);
        var summary = new StudentAiContextSummaryDto(
            EffectiveCefrLevel: cefr,
            EffectiveCourseLevel: course,
            LearningGoals: new[] { "Grammar" },
            DeviceAvailability: new[] { "Laptop" },
            StrongestSkill: null,
            WeakestSkill: null,
            ActiveWeaknesses: new[] { "Past Tense" },
            LastMentorFeedback: null);

        await service.GenerateMistakeWorkoutAsync(summary, "adaptive_mix", []);

        using var json = JsonDocument.Parse(body!);
        var prompt = json.RootElement.GetProperty("system_instruction").GetProperty("parts")[0].GetProperty("text").GetString()!;
        if (unmeasured)
        {
            Assert.Contains("not measured yet", prompt);
            Assert.DoesNotContain("A1", prompt);
        }
        else
        {
            Assert.Contains("B1 (Intermediate)", prompt);
        }
    }

    [Fact]
    public async Task GenerateQuestionExplanationAsync_MissingApiKey_ThrowsConflictException()
    {
        var options = Options.Create(new GeminiOptions { ApiKey = "", FeedbackApiKey = null });
        var service = new GeminiPersonalizationService(new HttpClient(), options, NullLogger<GeminiPersonalizationService>.Instance);

        await Assert.ThrowsAsync<ConflictException>(() =>
            service.GenerateQuestionExplanationAsync("SingleChoice", "What is X?", "", new List<ExerciseOptionDto>(), new List<string>(), "Grammar", null, "vi"));
    }

    [Fact]
    public async Task GenerateQuestionExplanationAsync_McqQuestion_ReturnsParsedExplanation()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "{\"explanation\":\"Option A is correct because of rule Y.\",\"incorrectOptionExplanations\":{\"B\":\"B is incorrect.\"},\"relatedKnowledge\":\"Past Simple\",\"commonMisconceptions\":\"Confusing did with done\"}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        string? capturedBody = null;
        var handler = new TestHttpMessageHandler(req =>
        {
            capturedBody = req.Content?.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
            };
        });

        var options = Options.Create(new GeminiOptions { ApiKey = "test-key" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        var optionsList = new List<ExerciseOptionDto>
        {
            new("A", "Option A text"),
            new("B", "Option B text")
        };

        var result = await service.GenerateQuestionExplanationAsync(
            "SingleChoice", "Choose the correct sentence.", "In 1999...", optionsList, new[] { "A" }, "Grammar", "Read carefully", "vi");

        Assert.NotNull(result);
        Assert.Equal("Option A is correct because of rule Y.", result.Explanation);
        Assert.NotNull(result.IncorrectOptionExplanations);
        Assert.Equal("B is incorrect.", result.IncorrectOptionExplanations["B"]);
        Assert.Equal("Past Simple", result.RelatedKnowledge);
        Assert.Equal("Confusing did with done", result.CommonMisconceptions);
        Assert.NotNull(capturedBody);
        Assert.DoesNotContain("additionalProperties", capturedBody, StringComparison.Ordinal);

        using var sentDoc = JsonDocument.Parse(capturedBody);
        var schemaProps = sentDoc.RootElement
            .GetProperty("generationConfig")
            .GetProperty("responseSchema")
            .GetProperty("properties");
        Assert.True(schemaProps.TryGetProperty("explanation", out _));
        Assert.False(schemaProps.TryGetProperty("relatedKnowledge", out _));
        Assert.False(schemaProps.TryGetProperty("commonMisconceptions", out _));
        var incorrectProps = schemaProps
            .GetProperty("incorrectOptionExplanations")
            .GetProperty("properties");
        Assert.True(incorrectProps.TryGetProperty("B", out _));
        Assert.False(incorrectProps.TryGetProperty("A", out _));
    }

    [Fact]
    public async Task GenerateQuestionExplanationAsync_McqWithNoWrongOptions_OmitsEmptyIncorrectOptionsSchema()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "{\"explanation\":\"Both options are correct.\",\"relatedKnowledge\":\"Usage\",\"commonMisconceptions\":\"None\"}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        string? capturedBody = null;
        var handler = new TestHttpMessageHandler(req =>
        {
            capturedBody = req.Content?.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
            };
        });

        var options = Options.Create(new GeminiOptions { ApiKey = "test-key" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.GenerateQuestionExplanationAsync(
            "MultipleChoice",
            "Select all valid options.",
            "",
            new List<ExerciseOptionDto> { new("A", "Option A") },
            new[] { "A" },
            "Grammar",
            null,
            "vi");

        Assert.NotNull(result);
        Assert.NotNull(capturedBody);
        Assert.DoesNotContain("additionalProperties", capturedBody, StringComparison.Ordinal);
        using var sentDoc = JsonDocument.Parse(capturedBody);
        var schemaProps = sentDoc.RootElement
            .GetProperty("generationConfig")
            .GetProperty("responseSchema")
            .GetProperty("properties");
        Assert.False(schemaProps.TryGetProperty("incorrectOptionExplanations", out _));
    }

    [Fact]
    public async Task GenerateQuestionExplanationAsync_EssayQuestion_ReturnsGradingGuide()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "{\"explanation\":\"A complete essay should clearly outline advantages and disadvantages.\",\"scoringGuide\":\"Award 4 points for task response, 3 for grammar, 3 for vocabulary.\",\"keyExpectedPoints\":[\"Point 1\",\"Point 2\"],\"commonStudentErrors\":[\"Error 1\"],\"feedbackGuidance\":\"Focus on structure.\"}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        var handler = new TestHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
        });

        var options = Options.Create(new GeminiOptions { ApiKey = "test-key" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.GenerateQuestionExplanationAsync(
            "Essay", "Discuss the pros and cons of AI.", "Modern era", new List<ExerciseOptionDto>(), new[] { "Sample answer" }, "Writing", null, "vi");

        Assert.NotNull(result);
        Assert.Equal("Award 4 points for task response, 3 for grammar, 3 for vocabulary.", result.ScoringGuide);
        Assert.NotNull(result.KeyExpectedPoints);
        Assert.Equal(2, result.KeyExpectedPoints.Count);
        Assert.Equal("Focus on structure.", result.FeedbackGuidance);
    }

    [Fact]
    public async Task AnalyzeEssaySubmissionAsync_SuccessfulResponse_ClampsPointsAndReturnsEvaluation()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "{\"suggestedPoints\":12.5,\"evaluationSummary\":\"Strong effort with clear arguments.\",\"grammarIssues\":[\"Minor comma splice\"],\"vocabularyNotes\":[\"Varied transitions\"],\"strengths\":[\"Logical flow\"],\"improvements\":[\"Add conclusion\"],\"contentAnalysis\":\"Solid coverage.\"}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        var handler = new TestHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
        });

        var options = Options.Create(new GeminiOptions { ApiKey = "test-key" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        // maxPoints = 10m, AI suggested 12.5m -> should clamp to 10m
        var result = await service.AnalyzeEssaySubmissionAsync(
            "Write an essay about nature.", "", "Nature is vital because...", 10m, "Writing", "Standard rubric", new[] { "Ecosystem", "Protection" }, "vi");

        Assert.NotNull(result);
        Assert.Equal(10.0m, result.SuggestedPoints);
        Assert.Equal("Strong effort with clear arguments.", result.EvaluationSummary);
        Assert.Single(result.GrammarIssues);
        Assert.Single(result.Strengths);
    }

    [Fact]
    public async Task GenerateMisconceptionNoteAsync_SuccessfulResponse_ReturnsNote()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "{\"possibleMisconception\":\"The student may have assumed that 'since' refers to a duration rather than a starting point in time.\"}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        var handler = new TestHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
        });

        var options = Options.Create(new GeminiOptions { ApiKey = "test-key" });
        var service = new GeminiPersonalizationService(new HttpClient(handler), options, NullLogger<GeminiPersonalizationService>.Instance);

        var note = await service.GenerateMisconceptionNoteAsync(
            "I haven't seen him _____ last week.", "for", "since", "Since is used with a specific point in time.");

        Assert.Equal("The student may have assumed that 'since' refers to a duration rather than a starting point in time.", note);
    }

    // ---- a call report names the shared topic of each mistake (learning-profile plan, slice 2.2)

    private const string SummaryResponse = """
    {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": "{\"encouragingFeedback\":\"Tot lam\",\"extractedMistakes\":[{\"mistakeType\":\"Grammar\",\"originalExcerpt\":\"I go yesterday\",\"correctedExcerpt\":\"I went yesterday\",\"explanation\":\"Dung qua khu don\",\"grammarRuleTag\":\"past-simple\",\"topicCode\":\"grammar.past\"}]}"
                        }
                    ]
                }
            }
        ]
    }
    """;

    [Fact]
    public async Task AnalyzeSessionSummaryAsync_AsksEachMistakeForAGrammarOrVocabularyTopicFromTheSharedList()
    {
        string? body = null;
        var service = CreateService(new TestHttpMessageHandler(req =>
        {
            body = req.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return Json(HttpStatusCode.OK, SummaryResponse);
        }));

        await service.AnalyzeSessionSummaryAsync(SampleContext, [("user", "I go to school yesterday", null)]);

        var root = JsonDocument.Parse(body!).RootElement;
        var mistake = root.GetProperty("generationConfig").GetProperty("responseSchema").GetProperty("properties")
            .GetProperty("extractedMistakes").GetProperty("items");
        var expected = LearningTopics.All
            .Where(t => t.Skill is CompanionSkills.Grammar or CompanionSkills.Vocabulary)
            .Select(t => t.Code)
            .ToList();
        Assert.Equal(expected, mistake.GetProperty("properties").GetProperty("topicCode").GetProperty("enum").EnumerateArray()
            .Select(e => e.GetString()!));
        Assert.Contains("topicCode", mistake.GetProperty("required").EnumerateArray().Select(e => e.GetString()!));
        var prompt = root.GetProperty("system_instruction").GetProperty("parts")[0].GetProperty("text").GetString()!;
        Assert.All(expected, code => Assert.Contains(code, prompt));
    }

    [Fact]
    public async Task AnalyzeSessionSummaryAsync_ReadsTheTopicOfEachMistake()
    {
        var service = CreateService(new TestHttpMessageHandler(_ => Json(HttpStatusCode.OK, SummaryResponse)));

        var result = await service.AnalyzeSessionSummaryAsync(SampleContext, [("user", "I go to school yesterday", null)]);

        Assert.Equal("grammar.past", Assert.Single(result.ExtractedMistakes).TopicCode);
    }

    // ---- the level a practice prompt states for each skill (learning companion, step 3)

    private static async Task<string> PromptSentAsync(Func<GeminiPersonalizationService, Task> call)
    {
        string? body = null;
        var handler = new TestHttpMessageHandler(request =>
        {
            body = request.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(PracticeReplies.Usable, Encoding.UTF8, "application/json") };
        });
        var service = new GeminiPersonalizationService(new HttpClient(handler),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" }), NullLogger<GeminiPersonalizationService>.Instance);
        await call(service);
        using var json = JsonDocument.Parse(body!);
        return json.RootElement.GetProperty("system_instruction").GetProperty("parts")[0].GetProperty("text").GetString()!;
    }

    private static StudentAiContextSummaryDto PracticeStudent(
        IReadOnlyList<StudentSkillLevelDto>? levels, string cefr = "A1", string course = "Beginner",
        Helix.Application.Features.AdaptivePlacement.AdaptivePlacementResult? placement = null) => new(
        EffectiveCefrLevel: cefr, EffectiveCourseLevel: course, LearningGoals: new[] { "Grammar" }, DeviceAvailability: new[] { "Laptop" },
        StrongestSkill: null, WeakestSkill: null, ActiveWeaknesses: new[] { "Past Tense" }, LastMentorFeedback: null,
        PlacementEvidence: placement, SkillLevels: levels);

    private static StudentSkillLevelDto PracticeLevel(string skill, string? band, string? held = null) => new(
        skill, band, held, band is null ? "NoData" : "Developing", band is null ? null : 0.8123m, band is null ? 0m : 0.3333m,
        band is null ? null : "Placement", band is null ? null : new DateTimeOffset(2026, 11, 18, 9, 0, 0, TimeSpan.Zero));

    [Fact]
    public async Task GenerateMistakeWorkoutAsync_WhenTheLevelIsHeld_TellsTheModelNotToAssumeALowerOne()
    {
        var prompt = await PromptSentAsync(service => service.GenerateMistakeWorkoutAsync(
            PracticeStudent([PracticeLevel("Grammar", "B2", held: "B1")]), "adaptive_mix", []));

        Assert.Contains("the newest result (B1) was lower and is not confirmed yet", prompt);
    }

    [Fact]
    public async Task GenerateMistakeWorkoutAsync_WithASkillState_SendsNoRawPlacementEvidence()
    {
        var placement = new Helix.Application.Features.AdaptivePlacement.AdaptivePlacementResult(
            1, 10, DateTimeOffset.UtcNow, "Completed", "StudentFinished", "Provisional", "B2", 10, 20, "adaptive-placement-rule-v3",
            [new(1, "Grammar", 10, 8, 10, "B2", [new("B2", 4, 3, 4)])]);

        var prompt = await PromptSentAsync(service => service.GenerateMistakeWorkoutAsync(
            PracticeStudent([PracticeLevel("Grammar", "B2")], placement: placement), "adaptive_mix", []));

        Assert.DoesNotContain("SupportedQuestionLevel", prompt);
        Assert.DoesNotContain("Bands", prompt);
        Assert.DoesNotContain("EstimationStatus", prompt);
        Assert.DoesNotContain("0.81", prompt);
        Assert.DoesNotContain("0.33", prompt);
    }

    [Fact]
    public async Task GenerateMistakeWorkoutAsync_WithASkillState_StatesTheGrammarAndVocabularyLevels()
    {
        var levels = new[] { PracticeLevel("Grammar", "B2"), PracticeLevel("Vocabulary", "C1"), PracticeLevel("Reading", "B1") };

        var prompt = await PromptSentAsync(service => service.GenerateMistakeWorkoutAsync(
            PracticeStudent(levels), "adaptive_mix", Array.Empty<AiRecordedMistakeItem>()));

        Assert.Contains("Grammar: B2 (question level, measured 2026-11-18)", prompt);
        Assert.Contains("Vocabulary: C1 (question level, measured 2026-11-18)", prompt);
        Assert.Contains("Other skills with a measured level: Reading B1", prompt);
        Assert.Contains("Do not infer Speaking, Pronunciation or Writing ability", prompt);
        Assert.DoesNotContain("Provisional placement evidence", prompt);
        // A measured skill is not also "not measured yet", and the default A1 is not stated.
        Assert.DoesNotContain("not measured yet", prompt);
        Assert.DoesNotContain("Student level: ", prompt);
        Assert.DoesNotContain("A1", prompt);
    }

    [Fact]
    public async Task GenerateMistakeWorkoutAsync_WithoutASkillState_SendsWhatItAlwaysSent()
    {
        var prompt = await PromptSentAsync(service => service.GenerateMistakeWorkoutAsync(
            PracticeStudent(null), "adaptive_mix", Array.Empty<AiRecordedMistakeItem>()));

        Assert.Contains("- Student level: not measured yet", prompt);
        Assert.Contains("- Provisional placement evidence: No structured adaptive-placement evidence is available.", prompt);
        Assert.Contains("Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,", prompt);
        Assert.Contains("convert raw scores directly to CEFR, or treat this evidence as a certified overall level.", prompt);
        Assert.DoesNotContain("Student level by skill", prompt);
    }

    private sealed class TestHttpMessageHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _responder;

        public TestHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> responder)
        {
            _responder = responder;
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            return Task.FromResult(_responder(request));
        }
    }
}
