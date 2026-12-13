using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>The Gemini writer and option judge against a fake provider: what they send, and how they read every kind of reply.</summary>
public class SelfStudyAiServicesTests
{
    private sealed class Provider(params Func<HttpRequestMessage, string, HttpResponseMessage>[] replies) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Calls { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = await request.Content!.ReadAsStringAsync(cancellationToken);
            Calls.Add((request, body));
            return replies[Math.Min(Calls.Count - 1, replies.Length - 1)](request, body);
        }
    }

    private static HttpResponseMessage Text(string text, string finish = "STOP") => new(HttpStatusCode.OK)
    {
        Content = new StringContent(JsonSerializer.Serialize(new
        {
            candidates = new[] { new { content = new { parts = new[] { new { text } } }, finishReason = finish } },
        }), Encoding.UTF8, "application/json"),
    };

    private static HttpResponseMessage Status(HttpStatusCode status) => new(status) { Content = new StringContent("{}") };

    private static readonly GeminiOptions Gemini = new()
    {
        ApiKey = "test-key", Model = "gemini-test", TransientRetryCount = 1, TransientRetryDelayMilliseconds = 0,
    };

    private static GeminiSelfStudyQuestionWriter Writer(Provider provider, SelfStudyAiOptions? options = null) =>
        new(new HttpClient(provider), Microsoft.Extensions.Options.Options.Create(Gemini), Microsoft.Extensions.Options.Options.Create(options ?? new SelfStudyAiOptions()));

    private static GeminiSelfStudyOptionJudge Judge(Provider provider) =>
        new(new HttpClient(provider), Microsoft.Extensions.Options.Options.Create(Gemini), Microsoft.Extensions.Options.Options.Create(new SelfStudyAiOptions { JudgeModel = "judge-model" }));

    private static readonly SelfStudyWriteRequest Request = new("Grammar", "A1", 5, ["Present simple"], ["They ___ happy."]);

    private const string OneQuestion = """
        [{"prompt":"She ___ to school.","options":["goes","go","going","gone"],"correctAnswer":"goes","label":"Present simple",
          "rationaleVi":"Chủ ngữ số ít.","commonMistakeVi":""}]
        """;

    // ---- the writer

    [Fact]
    public async Task Writer_SendsOnlySelfStudyContent_AndReadsTheQuestions()
    {
        var provider = new Provider((_, _) => Text(OneQuestion));

        var result = await Writer(provider).WriteAsync(Request);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal("self-study-writer-v6", result.PromptVersion);
        Assert.Equal("goes", Assert.Single(result.Questions).CorrectAnswer);
        var (request, body) = Assert.Single(provider.Calls);
        Assert.Contains("models/gemini-test:generateContent", request.RequestUri!.ToString());
        Assert.Contains("Present simple", body);
        Assert.Contains("They ___ happy.", body);
        Assert.Contains("responseSchema", body);
        Assert.Contains("\"thinkingBudget\":0", body);
    }

    // The writer picks a label from those offered (the bank's, then the general topic labels), so it never makes up one that would
    // fall into "other".
    // Slice 3.3: about half of a job's questions practise what the student needs most; FOCUS is data, like LABELS.
    [Fact]
    public async Task Writer_ToldWhatToFocusOn_PutsItInThePrompt()
    {
        var provider = new Provider((_, _) => Text(OneQuestion));

        await Writer(provider).WriteAsync(Request with { Labels = ["Present simple", "Past tenses"], Focus = ["Past tenses"] });

        var body = Assert.Single(provider.Calls).Body;
        Assert.Contains("FOCUS: [\\u0022Past tenses\\u0022]", body);
        Assert.Contains("about half of the questions", body);
    }

    [Fact]
    public async Task Writer_MayOnlyUseAnOfferedLabel()
    {
        var provider = new Provider((_, _) => Text(OneQuestion));

        await Writer(provider).WriteAsync(Request with { Labels = ["Present simple", "Past tenses"] });

        using var body = JsonDocument.Parse(Assert.Single(provider.Calls).Body);
        var label = body.RootElement.GetProperty("generationConfig").GetProperty("responseSchema")
            .GetProperty("items").GetProperty("properties").GetProperty("label");
        Assert.Equal(["Present simple", "Past tenses"], label.GetProperty("enum").EnumerateArray().Select(e => e.GetString()));
        var prompt = body.RootElement.GetRawText();
        Assert.Contains("LABELS:", prompt);
        Assert.DoesNotContain("write a short new one", prompt);
    }

    [Fact]
    public async Task Writer_UsesItsOwnModel_WhenOneIsSet()
    {
        var provider = new Provider((_, _) => Text(OneQuestion));

        var result = await Writer(provider, new SelfStudyAiOptions { Model = "writer-model" }).WriteAsync(Request);

        Assert.Equal("writer-model", result.Model);
        Assert.Contains("models/writer-model:", provider.Calls[0].Request.RequestUri!.ToString());
    }

    [Theory]
    [InlineData("""{"questions":[{"prompt":"x ___"}]}""", "Succeeded")]
    [InlineData("""{"other":1}""", "Failed")]
    [InlineData("not json", "Failed")]
    public async Task Writer_ReadsAWrappedListAndRefusesAnythingElse(string reply, string status)
    {
        var result = await Writer(new Provider((_, _) => Text(reply))).WriteAsync(Request);

        Assert.Equal(status, result.ExecutionStatus);
    }

    [Fact]
    public async Task Writer_ACutOffReply_Fails() =>
        Assert.Equal("CATALOG_AI_INCOMPLETE_OUTPUT",
            (await Writer(new Provider((_, _) => Text(OneQuestion, "MAX_TOKENS"))).WriteAsync(Request)).ErrorCode);

    [Fact]
    public async Task Writer_RetriesATransientFailureOnce()
    {
        var provider = new Provider((_, _) => Status(HttpStatusCode.ServiceUnavailable), (_, _) => Text(OneQuestion));

        var result = await Writer(provider).WriteAsync(Request);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal(2, provider.Calls.Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.PaymentRequired, "CATALOG_AI_BALANCE_EXHAUSTED")]
    [InlineData(HttpStatusCode.BadRequest, "CATALOG_AI_REQUEST_FAILED")]
    [InlineData(HttpStatusCode.Forbidden, "CATALOG_AI_ACCESS_DENIED")]
    public async Task Writer_DoesNotRetryAPermanentFailure(HttpStatusCode status, string code)
    {
        var provider = new Provider((_, _) => Status(status));

        var result = await Writer(provider).WriteAsync(Request);

        Assert.Equal(code, result.ErrorCode);
        Assert.Single(provider.Calls);
    }

    [Fact]
    public async Task Writer_WithoutAKey_OrForALevelWithoutAGuide_CallsNothing()
    {
        var provider = new Provider((_, _) => Text(OneQuestion));
        var keyless = new GeminiSelfStudyQuestionWriter(new HttpClient(provider), Microsoft.Extensions.Options.Options.Create(new GeminiOptions()),
            Microsoft.Extensions.Options.Options.Create(new SelfStudyAiOptions()));

        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", (await keyless.WriteAsync(Request)).ErrorCode);
        Assert.Equal("SELF_STUDY_AI_NOT_WRITTEN", (await Writer(provider).WriteAsync(Request with { Level = "Z9" })).ErrorCode);
        Assert.Empty(provider.Calls);
    }

    // ---- the judge

    private static readonly SelfStudyJudgedSentence[] Sentences = [new("s1", "She goes to school."), new("s2", "She go to school.")];

    [Fact]
    public async Task Judge_SendsTheSentencesWithoutAnyAnswer_AndReadsTheVerdicts()
    {
        var provider = new Provider((_, _) => Text("""[{"id":"s1","acceptable":true},{"id":"s2","acceptable":false}]"""));

        var result = await Judge(provider).JudgeAsync(Sentences);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal("judge-model", result.Model);
        Assert.True(result.Acceptable["s1"]);
        Assert.False(result.Acceptable["s2"]);
        var body = provider.Calls[0].Body;
        Assert.Contains("She go to school.", body);
        Assert.DoesNotContain("correct", body.Replace("correct, natural English", ""), StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("""[{"id":"s1","acceptable":true}]""")] // one left out
    [InlineData("""[{"id":"s1","acceptable":true},{"id":"s1","acceptable":false},{"id":"s2","acceptable":false}]""")] // repeated
    [InlineData("""[{"id":"s1","acceptable":true},{"id":"s9","acceptable":false},{"id":"s2","acceptable":false}]""")] // unknown
    [InlineData("""[{"id":"s1"},{"id":"s2","acceptable":false}]""")] // no verdict
    [InlineData("nonsense")]
    public async Task Judge_AnUnreadableReply_IsAskedOnceMore_ThenFails(string reply)
    {
        var provider = new Provider((_, _) => Text(reply));

        var result = await Judge(provider).JudgeAsync(Sentences);

        Assert.Equal("CATALOG_AI_INVALID_REVIEW", result.ErrorCode);
        Assert.Equal(2, provider.Calls.Count);
    }

    [Fact]
    public async Task Judge_ReadsAWrappedList() =>
        Assert.Equal("Succeeded", (await Judge(new Provider((_, _) =>
            Text("""{"verdicts":[{"id":"s1","acceptable":true},{"id":"s2","acceptable":false}]}"""))).JudgeAsync(Sentences)).ExecutionStatus);

    [Fact]
    public async Task Judge_ARateLimit_IsReportedAsIs()
    {
        var provider = new Provider((_, _) => Status(HttpStatusCode.TooManyRequests));

        var result = await Judge(provider).JudgeAsync(Sentences);

        Assert.Equal("CATALOG_AI_RATE_LIMITED", result.ErrorCode);
        Assert.Equal(2, provider.Calls.Count); // one retry, it is transient
    }

    // ---- the options

    [Fact]
    public void Options_AreOffByDefault_AndKeepNumbersInRange()
    {
        Assert.False(new SelfStudyAiOptions().ToPolicy().Enabled);

        var policy = new SelfStudyAiOptions { Enabled = true, UnseenThreshold = 0, MaxDraftsPerCell = 9999, JobTimeoutSeconds = 5 }.ToPolicy();

        Assert.True(policy.Enabled);
        Assert.Equal(1, policy.UnseenThreshold);
        Assert.Equal(500, policy.MaxDraftsPerCell);
        Assert.Equal(TimeSpan.FromSeconds(30), policy.JobTimeout);
        Assert.Equal(12, policy.MaxJobsPerStudentPerDay);
        Assert.Equal((TimeSpan.FromSeconds(30), 3), (policy.FollowUpPause, policy.MaxFollowUps));
    }

    // ---- follow-up jobs

    [Fact]
    public void Queue_AllowsAFewFollowUpsInARow_AndASessionEventStartsANewRun()
    {
        var queue = new SelfStudyAiQueue(Microsoft.Extensions.Logging.Abstractions.NullLogger<SelfStudyAiQueue>.Instance);

        var firstRun = Enumerable.Range(0, 4).Select(_ => queue.TryFollowUp(10, "Grammar", 3)).ToList();
        var otherSkill = queue.TryFollowUp(10, "Vocabulary", 3);
        queue.RequestCheck(10, "Grammar", 5); // the student started or ended a session
        var afterSession = queue.TryFollowUp(10, "Grammar", 3);

        Assert.Equal([true, true, true, false], firstRun);
        Assert.True(otherSkill);
        Assert.True(afterSession);
    }

    [Fact]
    public void Queue_WarmsUpAStudentAndSkillAtMostOnceInTheInterval()
    {
        var queue = new SelfStudyAiQueue(Microsoft.Extensions.Logging.Abstractions.NullLogger<SelfStudyAiQueue>.Instance);
        var now = new DateTimeOffset(2026, 12, 2, 8, 0, 0, TimeSpan.Zero);

        var first = queue.TryWarmUp(27, "Grammar", now);
        var again = queue.TryWarmUp(27, "Grammar", now.AddMinutes(9));
        var otherSkill = queue.TryWarmUp(27, "Vocabulary", now.AddMinutes(1));
        var later = queue.TryWarmUp(27, "Grammar", now + SelfStudyAiQueue.WarmUpInterval);

        Assert.Equal((true, false, true, true), (first, again, otherSkill, later));
    }
}
