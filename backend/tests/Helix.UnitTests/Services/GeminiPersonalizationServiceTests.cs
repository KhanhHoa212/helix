using System.Net;
using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiPractice.DTOs;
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
                    ? Json(HttpStatusCode.OK, """{"candidates":[{"content":{"parts":[{"text":"[]"}]}}]}""")
                    : Json(HttpStatusCode.OK, OkTurnResponse);
            }),
            new GeminiOptions { ApiKey = "test-key", Model = "default-model", FastModel = "fast-model", AnalysisModel = "analysis-model" });

        await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);
        await service.GenerateSkillWorkoutAsync(
            new StudentAiContextSummaryDto("B1", "Intermediate", ["Grammar"], ["Laptop"], null, null, ["Past Tense"], null),
            "Grammar");

        Assert.Contains("models/fast-model:generateContent", urls[0]);
        Assert.Contains("models/analysis-model:generateContent", urls[1]);
    }

    [Fact]
    public void Options_WithoutRoleModels_FallBackToDefaultModel()
    {
        var options = new GeminiOptions { Model = "gemini-3.1-flash-lite" };
        Assert.Equal("gemini-3.1-flash-lite", options.FastModel);
        Assert.Equal("gemini-3.1-flash-lite", options.AnalysisModel);
    }

    private sealed class DelegatingTestHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond)
        : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            respond(request, cancellationToken);
    }

    [Fact]
    public async Task GenerateSkillWorkoutAsync_SuccessfulResponse_ReturnsQuestions()
    {
        var jsonResponse = """
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": "[{\"id\":\"q1\",\"skillAreaName\":\"Grammar\",\"type\":\"multiple_choice\",\"prompt\":\"Choose the correct verb\",\"options\":[{\"id\":\"A\",\"content\":\"goes\"},{\"id\":\"B\",\"content\":\"went\"}],\"acceptedAnswers\":[\"B\"],\"explanation\":\"Past tense of go is went.\"}]"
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

        var summary = new StudentAiContextSummaryDto(
            EffectiveCefrLevel: "B1",
            EffectiveCourseLevel: "Intermediate",
            LearningGoals: new[] { "Grammar" },
            DeviceAvailability: new[] { "Laptop" },
            StrongestSkill: null,
            WeakestSkill: null,
            ActiveWeaknesses: new[] { "Past Tense" },
            LastMentorFeedback: null);

        var result = await service.GenerateSkillWorkoutAsync(summary, "Grammar");

        Assert.NotNull(result);
        Assert.Single(result);
        Assert.Equal("q1", result[0].Id);
        Assert.Equal("Grammar", result[0].SkillAreaName);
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
