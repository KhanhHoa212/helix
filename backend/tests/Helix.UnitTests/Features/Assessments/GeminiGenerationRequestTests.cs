using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.Assessments;

// What the generator sends to the provider (thinking budget, output cap), how provider failures and timeouts are
// reported, and how unreadable provider output is handled.
public class GeminiGenerationRequestTests
{
    private const string EmptyAnswer = """{"candidates":[{"content":{"parts":[{"text":"{\"proposals\":[],\"partial\":false}"}]},"finishReason":"STOP"}]}""";
    private const string DailyQuota = """{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}""";
    private const string Solution = """{"solutions":[{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"evidenceQuote":null,"rationale":"Because of now.","suggestedCefr":"A2"}]}""";
    private const string Critique = """{"checks":[{"questionId":1,"explanationSupported":true,"problem":"","classificationSupported":true,"classificationProblem":""}]}""";
    private const string PerMinuteQuota = """{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel"}]}]}}""";

    [Fact]
    public async Task Extract_ByDefault_TurnsThinkingOff()
    {
        var body = await SentBody("ExtractQuestions", new GeminiOptions());

        Assert.Contains("\"thinkingBudget\":0", body);
        Assert.Contains("\"maxOutputTokens\":32000", body);
    }

    [Fact]
    public async Task Generate_ByDefault_LeavesThinkingToTheProvider()
    {
        var body = await SentBody("GenerateQuestions", new GeminiOptions());

        Assert.DoesNotContain("thinkingConfig", body);
        Assert.Contains("\"maxOutputTokens\":32000", body);
    }

    [Theory]
    [InlineData("GenerateQuestions", 2048, 2048)]
    [InlineData("ExtractQuestions", 512, 512)]
    [InlineData("GenerateQuestions", 99999, 24576)]
    public async Task ConfiguredBudget_IsSentAndCappedAtTheModelMaximum(string mode, int configured, int sent)
    {
        var options = new GeminiOptions { ExtractThinkingBudget = configured, GenerateThinkingBudget = configured };

        Assert.Contains($"\"thinkingBudget\":{sent}", await SentBody(mode, options));
    }

    [Fact]
    public async Task NegativeBudget_RestoresTheProviderDefault()
    {
        var body = await SentBody("ExtractQuestions", new GeminiOptions { ExtractThinkingBudget = -1 });

        Assert.DoesNotContain("thinkingConfig", body);
    }

    [Fact]
    public async Task ModelsOtherThanFlash_NeverReceiveABudgetTheyMayRefuse()
    {
        var body = await SentBody("ExtractQuestions", new GeminiOptions { Model = "gemini-2.5-pro" });

        Assert.DoesNotContain("thinkingConfig", body);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, DailyQuota, "CATALOG_AI_QUOTA_EXHAUSTED")]
    [InlineData(HttpStatusCode.TooManyRequests, PerMinuteQuota, "CATALOG_AI_RATE_LIMITED")]
    [InlineData(HttpStatusCode.TooManyRequests, "", "CATALOG_AI_RATE_LIMITED")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "", "CATALOG_AI_UNAVAILABLE")]
    [InlineData(HttpStatusCode.Unauthorized, "", "CATALOG_AI_ACCESS_DENIED")]
    [InlineData(HttpStatusCode.NotFound, "", "CATALOG_AI_MODEL_UNAVAILABLE")]
    [InlineData(HttpStatusCode.BadRequest, "", "CATALOG_AI_REQUEST_FAILED")]
    public async Task Generator_ProviderFailure_IsReportedWithAPreciseCode(HttpStatusCode status, string body, string expected)
    {
        var generator = new GeminiCatalogQuestionGenerator(new HttpClient(new Fixed(status, body)),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));

        var result = await generator.GenerateAsync(Request("GenerateQuestions"), default);

        Assert.Equal(expected, result.ErrorCode);
    }

    [Fact]
    public async Task Reviewer_DailyQuota_IsDistinguishedFromAPerMinuteLimit()
    {
        var daily = new GeminiCatalogReviewer(new HttpClient(new Fixed(HttpStatusCode.TooManyRequests, DailyQuota)),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));
        var minute = new GeminiCatalogReviewer(new HttpClient(new Fixed(HttpStatusCode.TooManyRequests, PerMinuteQuota)),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));
        CatalogReviewQuestion[] questions = [new(1, "Look! Sara ____ a book now.", "Grammar", "A2", [new("A", "is reading"), new("B", "reads")], ["A"], "Now.", null)];

        Assert.Equal("CATALOG_AI_QUOTA_EXHAUSTED", (await daily.ReviewAsync(questions, default)).ErrorCode);
        Assert.Equal("CATALOG_AI_RATE_LIMITED", (await minute.ReviewAsync(questions, default)).ErrorCode);
    }

    [Fact]
    public async Task Review_BothPassesSucceed_ReturnsSucceeded()
    {
        var result = await Reviewer(new Scripted(Ok(Solution), Ok(Critique))).ReviewAsync([ReviewQuestion()], default);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Null(result.ErrorCode);
    }

    [Fact]
    public async Task Review_FirstPassTimeout_ReturnsTheTimeoutCode()
    {
        var result = await Reviewer(new Scripted(new TaskCanceledException("client timeout"))).ReviewAsync([ReviewQuestion()], default);

        Assert.Equal("CATALOG_AI_TIMEOUT", result.ErrorCode);
    }

    [Fact]
    public async Task Review_SecondPassTimeout_ReturnsTheTimeoutCode()
    {
        var result = await Reviewer(new Scripted(Ok(Solution), new TaskCanceledException("client timeout"))).ReviewAsync([ReviewQuestion()], default);

        Assert.Equal("CATALOG_AI_TIMEOUT", result.ErrorCode);
    }

    [Fact]
    public async Task Review_MalformedSolution_IsReportedAsAnInvalidReview()
    {
        var result = await Reviewer(new Scripted(Ok("""{"solutions":[]}"""))).ReviewAsync([ReviewQuestion()], default);

        Assert.Equal("CATALOG_AI_INVALID_REVIEW", result.ErrorCode);
    }

    [Fact]
    public async Task Generator_Timeout_UsesTheGenerationSpecificCode()
    {
        var generator = new GeminiCatalogQuestionGenerator(new HttpClient(new Scripted(new TaskCanceledException("client timeout"))),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));

        var result = await generator.GenerateAsync(Request("GenerateQuestions"), default);

        Assert.Equal("CATALOG_AI_GENERATION_TIMEOUT", result.ErrorCode);
    }

    [Fact]
    public async Task Generator_NullPartialFlag_IsTreatedAsNotPartialInsteadOfFailingTheRun()
    {
        var generator = new GeminiCatalogQuestionGenerator(new HttpClient(new Scripted(Ok("""{"proposals":[],"partial":null}"""))),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));

        var result = await generator.GenerateAsync(Request("GenerateQuestions"), default);

        Assert.Null(result.ErrorCode);
        Assert.False(result.Partial);
    }

    [Fact]
    public async Task Generator_UnreadableProposal_IsReportedAsInvalidOutput()
    {
        var payload = """{"proposals":[{"id":"p1","entryKind":"question","question":{"skillCode":"Grammar","type":"NotAType","prompt":"x","options":[]}}],"partial":false}""";
        var generator = new GeminiCatalogQuestionGenerator(new HttpClient(new Scripted(Ok(payload))),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));

        var result = await generator.GenerateAsync(Request("GenerateQuestions"), default);

        Assert.Equal("CATALOG_AI_INVALID_OUTPUT", result.ErrorCode);
    }

    private static async Task<string> SentBody(string mode, GeminiOptions options)
    {
        options.ApiKey = "synthetic-test-only";
        var handler = new Capturing();
        var result = await new GeminiCatalogQuestionGenerator(new HttpClient(handler), Options.Create(options)).GenerateAsync(Request(mode), default);
        Assert.Null(result.ErrorCode);
        return handler.Body;
    }

    private static CatalogGenerationRequest Request(string mode) => new(mode, ["Grammar"], ["A2"], 3, "",
        new CatalogLookupDto([new(6, "Grammar", "Grammar", "Question")]),
        [new CatalogGenerationSource(1, 1, "Document text", "Some source text.")]);

    private static GeminiCatalogReviewer Reviewer(HttpMessageHandler handler) =>
        new(new HttpClient(handler), Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only", Model = "gemini-test" }));

    private static CatalogReviewQuestion ReviewQuestion() => new(1, "Look! Sara ____ a book now.", "Grammar", "A2",
        [new("A", "is reading"), new("B", "reads")], ["A"], "Now signals an action in progress.", "Source passage about the present continuous.");

    private static HttpResponseMessage Ok(string payload) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(JsonSerializer.Serialize(new
        {
            candidates = new[] { new { content = new { parts = new[] { new { text = payload } } }, finishReason = "STOP" } }
        }), Encoding.UTF8, "application/json")
    };

    // Returns the scripted responses in order; a scripted exception is thrown instead of returning a response.
    private sealed class Scripted(params object[] steps) : HttpMessageHandler
    {
        private readonly Queue<object> queue = new(steps);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            queue.Dequeue() switch
            {
                Exception exception => Task.FromException<HttpResponseMessage>(exception),
                HttpResponseMessage response => Task.FromResult(response),
                _ => throw new InvalidOperationException("Unexpected scripted step.")
            };
    }

    private sealed class Capturing : HttpMessageHandler
    {
        public string Body { get; private set; } = "";
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Body = await request.Content!.ReadAsStringAsync(cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(EmptyAnswer, Encoding.UTF8, "application/json") };
        }
    }

    private sealed class Fixed(HttpStatusCode status, string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
    }
}
