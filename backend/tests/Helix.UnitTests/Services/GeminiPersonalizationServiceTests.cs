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
                                "text": "{\"studentTranscript\":\"Hello teacher\",\"feedback\":{\"score\":85,\"grammarNote\":\"Rất tốt\",\"pronunciationNote\":\"Rõ ràng\",\"correctedSentence\":\"Hello teacher!\"},\"aiReplyText\":\"Hi! How are you today?\",\"suggestedReplies\":[\"I am good\",\"Not bad\"]}"
                            }
                        ]
                    }
                }
            ]
        }
        """;

        var handler = new TestHttpMessageHandler(req =>
        {
            Assert.Contains("models/gemini-3.5-flash:generateContent", req.RequestUri!.ToString());
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(jsonResponse, Encoding.UTF8, "application/json")
            };
        });

        var options = Options.Create(new GeminiOptions
        {
            ApiKey = "test-key",
            AnalysisModel = "gemini-3.5-flash",
            ThinkingLevel = "minimal"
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
                                    "text": "{\"studentTranscript\":\"Hi\",\"feedback\":{\"score\":90,\"grammarNote\":\"Tốt\",\"pronunciationNote\":\"Tốt\",\"correctedSentence\":\"Hi!\"},\"aiReplyText\":\"Hello!\",\"suggestedReplies\":[\"A\",\"B\"]}"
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
            AnalysisModel = "gemini-3.5-flash"
        });

        var client = new HttpClient(handler);
        var service = new GeminiPersonalizationService(client, options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.NotNull(result);
        Assert.Equal("Hello!", result.AiReplyText);
        Assert.Equal(2, attempts);
    }

    [Fact]
    public async Task EvaluateAndReplyTurnAsync_PrimaryModelPersistentRateLimit_FallsBackToFallbackModel()
    {
        var attempts = 0;
        var handler = new TestHttpMessageHandler(req =>
        {
            attempts++;
            if (req.RequestUri!.ToString().Contains("gemini-3.8-flash"))
            {
                return new HttpResponseMessage(HttpStatusCode.TooManyRequests)
                {
                    Content = new StringContent("{\"error\":{\"message\":\"Resource exhausted\"}}", Encoding.UTF8, "application/json")
                };
            }

            var jsonResponse = """
            {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": "{\"studentTranscript\":\"Hi\",\"feedback\":{\"score\":90,\"grammarNote\":\"Tốt\",\"pronunciationNote\":\"Tốt\",\"correctedSentence\":\"Hi!\"},\"aiReplyText\":\"Hello!\",\"suggestedReplies\":[\"A\",\"B\"]}"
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
            AnalysisModel = "gemini-3.8-flash",
            FallbackModel = "gemini-3.5-flash-lite",
            ThinkingLevel = "minimal"
        });

        var client = new HttpClient(handler);
        var service = new GeminiPersonalizationService(client, options, NullLogger<GeminiPersonalizationService>.Instance);

        var result = await service.EvaluateAndReplyTurnAsync(SampleContext, "Hi", null, null);

        Assert.NotNull(result);
        Assert.Equal("Hello!", result.AiReplyText);
        // 2 attempts for primary model (initial + retry) + 1 attempt for fallback model = 3
        Assert.Equal(3, attempts);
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
