using System.Net;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.UnitTests.Features.Assessments;
using Microsoft.Extensions.Logging.Abstractions;

namespace Helix.UnitTests.Services;

public class DeepSeekListeningQuizWriterTests
{
    private static readonly IReadOnlyList<TranscriptSentenceDto> Sentences =
    [
        new("s1", "Egyptians wrote a dream book.", 6.6, 13.8),
        new("s2", "We still do not have any definite answers.", 13.8, 20.7)
    ];

    private static DeepSeekListeningQuizWriter Writer(ScriptedHandler handler, Action<DeepSeekOptions>? tweak = null)
    {
        var options = new DeepSeekOptions { ApiKey = "synthetic-test-only", TransientRetryCount = 0 };
        tweak?.Invoke(options);
        return new DeepSeekListeningQuizWriter(
            new HttpClient(handler),
            Microsoft.Extensions.Options.Options.Create(options),
            NullLogger<DeepSeekListeningQuizWriter>.Instance);
    }

    [Fact]
    public async Task Generate_SendsTheLevelAndTranscript_AndReadsTheQuestions()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Respond(DeepSeekReplies.Ok("""
            {"questions":[{"kind":"true_false","question":"Egyptians wrote a dream book.","options":["True","False"],
              "correctIndex":0,"evidenceSentenceIds":["s1"],"explanation":"Vì người nói nói vậy."}]}
            """)));

        var questions = await Writer(handler).GenerateAsync(
            "Why do we dream?", Sentences, 4, "A2", ["Who wrote the dream book?"]);

        var q = Assert.Single(questions);
        Assert.Equal("true_false", q.Kind);
        Assert.Equal(["s1"], q.EvidenceSentenceIds);
        var body = handler.Body(0);
        var prompt = body.GetProperty("messages")[0].GetProperty("content").GetString()!;
        Assert.Contains("Student level: A2", prompt);
        Assert.Contains("beginner", prompt);
        Assert.Contains("[s1 0:06] Egyptians wrote a dream book.", prompt);
        Assert.Contains("Write exactly 4 questions.", prompt);
        Assert.Contains("Do not ask them again", prompt);
        Assert.Contains("- Who wrote the dream book?", prompt);
        // A student is waiting for the video: no reasoning phase by default.
        Assert.Equal("disabled", body.GetProperty("thinking").GetProperty("type").GetString());
        Assert.Equal("json_object", body.GetProperty("response_format").GetProperty("type").GetString());
    }

    [Fact]
    public async Task Review_ReadsOneVerdictPerQuestion()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Respond(DeepSeekReplies.Ok(
            """{"reviews":[{"questionId":"q1","keep":true,"reason":"ok"},{"questionId":"q2","keep":false,"reason":"trivia"}]}""")));
        var questions = new List<ListeningQuizQuestionDto>
        {
            new("q1", "true_false", "A?", ["True", "False"], 0, "x", "Egyptians wrote a dream book.", 6.6, 13.8, 1),
            new("q2", "true_false", "B?", ["True", "False"], 1, "x", "We still do not have any definite answers.", 13.8, 20.7, 1)
        };

        var reviews = await Writer(handler).ReviewAsync("Why do we dream?", Sentences, questions, "C1");

        Assert.Equal([true, false], reviews.Select(r => r.Keep));
        var prompt = handler.Body(0).GetProperty("messages")[0].GetProperty("content").GetString()!;
        Assert.Contains("Student level: C1", prompt);
        Assert.Contains("advanced", prompt);
    }

    [Fact]
    public void AvoidSection_IsEmptyOnAFirstTry() =>
        Assert.Equal(string.Empty, DeepSeekListeningQuizWriter.AvoidSection([]));

    [Theory]
    [InlineData("A1", "beginner")]
    [InlineData("B1", "intermediate")]
    [InlineData("B2", "advanced")]
    [InlineData("C2", "advanced")]
    public void LevelGuidance_ChangesWithTheLevel(string level, string expected) =>
        Assert.Contains(expected, DeepSeekListeningQuizWriter.LevelGuidance(level));

    [Fact]
    public async Task WithoutAKey_SaysTheAiIsUnavailable()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.OK));

        var error = await Assert.ThrowsAsync<ServiceUnavailableException>(() =>
            Writer(handler, o => o.ApiKey = "").GenerateAsync("t", Sentences, 4, "B1", []));

        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", error.Code);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task RateLimited_AsksTheStudentToTryAgainSoon()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.TooManyRequests));

        var error = await Assert.ThrowsAsync<AiQuotaExceededException>(() =>
            Writer(handler).GenerateAsync("t", Sentences, 4, "B1", []));

        Assert.Equal(AiQuotaExceededException.RateLimitCode, error.Code);
    }

    [Fact]
    public async Task UnreadableJson_SaysTheAiIsUnavailable()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Respond(DeepSeekReplies.Ok("{\"questions\": \"nope\"}")));

        await Assert.ThrowsAsync<ServiceUnavailableException>(() =>
            Writer(handler).GenerateAsync("t", Sentences, 4, "B1", []));
    }
}
