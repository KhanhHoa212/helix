using System.Net;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.Assessments;

// The four services that moved to DeepSeek keep the same prompts, the same result rules and the same error codes as on
// Gemini, so the Coordinator and the student see identical behaviour whichever provider is configured.
public sealed class DeepSeekServicesTests
{
    private static IOptions<DeepSeekOptions> Options(Action<DeepSeekOptions>? tweak = null)
    {
        var options = new DeepSeekOptions { ApiKey = "synthetic-test-only", TransientRetryDelayMilliseconds = 0 };
        tweak?.Invoke(options);
        return Microsoft.Extensions.Options.Options.Create(options);
    }

    private static string Thinking(ScriptedHandler handler, int index = 0) =>
        handler.Body(index).GetProperty("thinking").GetProperty("type").GetString()!;

    // ---- question generator ----

    private const string GeneratedProposals = """
        {"proposals":[{"id":"p1","entryKind":"question","question":{"skillCode":"Grammar","skillAreaId":1,"type":"SingleChoice",
          "prompt":"She ____ here since 2020.","maxPoints":1,"targetCefr":"A2","detailLabel":"Present perfect",
          "options":[{"optionKey":"A","content":"lives","displayOrder":0,"isCorrect":false},
                     {"optionKey":"B","content":"has lived","displayOrder":1,"isCorrect":true}],
          "explanation":{"rationale":"since + present perfect"}},"set":null,
          "references":[{"segmentId":1,"quote":"She ____ here since 2020."}],"warnings":[],"answerEvidenceQuote":null}],"partial":false}
        """;

    private static CatalogGenerationRequest GenerationRequest(string mode) => new(mode, ["Grammar"], ["A2"], 10, "",
        new CatalogLookupDto([new(1, "Grammar", "Grammar", "SingleQuestion")]),
        [new CatalogGenerationSource(1, 10, "Page 1", "She ____ here since 2020.")], AutoClassify: true);

    [Theory]
    [InlineData("ExtractQuestions", "disabled")]
    [InlineData("GenerateQuestions", "enabled")]
    public async Task Generator_ReturnsTheProposals_ThroughTheSharedPrompt(string mode, string expectedThinking)
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(GeneratedProposals));
        var generator = new DeepSeekCatalogQuestionGenerator(new HttpClient(handler), Options());

        var result = await generator.GenerateAsync(GenerationRequest(mode), default);

        Assert.Null(result.ErrorCode);
        Assert.Equal("catalog-document-v10", result.PromptVersion);
        Assert.Equal("deepseek-flash", result.Model);
        var proposal = Assert.Single(result.Proposals);
        Assert.Equal("p1", proposal.Id);
        Assert.Equal("has lived", proposal.Question!.Options.Single(o => o.IsCorrect).Content);
        Assert.False(result.Partial);
        Assert.Equal(expectedThinking, Thinking(handler));
        var prompt = handler.Body(0).GetProperty("messages")[0].GetProperty("content").GetString()!;
        Assert.Contains($"\"Mode\":\"{mode}\"", prompt.Replace(" ", ""), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("extract every existing question in SOURCE_DATA", prompt);
    }

    [Fact]
    public async Task Generator_ReportsProviderFailures_WithTheCatalogCodes()
    {
        var unavailable = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.ServiceUnavailable));
        var denied = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.Unauthorized));
        var cutOff = new ScriptedHandler(_ => DeepSeekReplies.Ok("{", "length"));
        var notJson = new ScriptedHandler(_ => DeepSeekReplies.Ok("this is not json"));
        var wrongShape = new ScriptedHandler(_ => DeepSeekReplies.Ok("""{"proposals":[null]}"""));

        async Task<CatalogGenerationResult> Run(ScriptedHandler handler) =>
            await new DeepSeekCatalogQuestionGenerator(new HttpClient(handler), Options()).GenerateAsync(GenerationRequest("ExtractQuestions"), default);

        Assert.Equal("CATALOG_AI_UNAVAILABLE", (await Run(unavailable)).ErrorCode);
        Assert.Equal(3, unavailable.Requests.Count);
        Assert.Equal("CATALOG_AI_ACCESS_DENIED", (await Run(denied)).ErrorCode);
        Assert.Equal("CATALOG_AI_INCOMPLETE_OUTPUT", (await Run(cutOff)).ErrorCode);
        Assert.Equal("CATALOG_AI_INVALID_OUTPUT", (await Run(notJson)).ErrorCode);
        Assert.Equal("CATALOG_AI_INVALID_OUTPUT", (await Run(wrongShape)).ErrorCode);
        var failed = await Run(unavailable);
        Assert.Empty(failed.Proposals);
        Assert.True(failed.Partial);
    }

    [Fact]
    public async Task Generator_WithoutAKey_IsNotConfigured_AndSendsNothing()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(GeneratedProposals));
        var generator = new DeepSeekCatalogQuestionGenerator(new HttpClient(handler), Options(o => o.ApiKey = ""));

        var result = await generator.GenerateAsync(GenerationRequest("ExtractQuestions"), default);

        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", result.ErrorCode);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Generator_ANetworkTimeout_IsNamedAsAGenerationTimeout()
    {
        var handler = new ScriptedHandler(_ => throw new TaskCanceledException("timed out"));
        var generator = new DeepSeekCatalogQuestionGenerator(new HttpClient(handler), Options());

        var result = await generator.GenerateAsync(GenerationRequest("ExtractQuestions"), default);

        Assert.Equal("CATALOG_AI_GENERATION_TIMEOUT", result.ErrorCode);
    }

    // ---- completer ----

    private static CatalogCompletionRequest CompletionRequest() => new(10,
        [new(101, 10, "Page 1", "She ____ here since 2020.")],
        [new("p1#0", "Grammar", "SingleChoice", "She ____ here since 2020.",
            [new("A", "lives", 0, false), new("B", "has lived", 1, false)], null, null, new(true, true, true))]);

    private const string CompletedItems =
        """{"items":[{"itemKey":"p1#0","independentAnswerKeys":["B"],"confident":true,"explanationVi":"Giải thích.","suggestedCefr":"A2","rationale":"ok"}]}""";

    [Fact]
    public async Task Completer_ReturnsTheItems_AndSolvesWithThinking()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(CompletedItems));
        var completer = new DeepSeekCatalogQuestionCompleter(new HttpClient(handler), Options());

        var result = await completer.CompleteAsync(CompletionRequest(), default);

        Assert.Null(result.ErrorCode);
        Assert.Equal("catalog-complete-v1", result.PromptVersion);
        var item = Assert.Single(result.Items);
        Assert.Equal(["B"], item.IndependentAnswerKeys);
        Assert.True(item.Confident);
        Assert.Equal("enabled", Thinking(handler));
        Assert.Contains("independently", handler.Body(0).GetProperty("messages")[0].GetProperty("content").GetString());
    }

    [Fact]
    public async Task Completer_WithNothingToComplete_SendsNothing()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(CompletedItems));
        var completer = new DeepSeekCatalogQuestionCompleter(new HttpClient(handler), Options());

        var result = await completer.CompleteAsync(new(10, [], []), default);

        Assert.Null(result.ErrorCode);
        Assert.Empty(result.Items);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Completer_OneOverloadedResponse_IsRetriedAndTheCompletionStillSucceeds()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.ServiceUnavailable), _ => DeepSeekReplies.Ok(CompletedItems));
        var completer = new DeepSeekCatalogQuestionCompleter(new HttpClient(handler), Options());

        var result = await completer.CompleteAsync(CompletionRequest(), default);

        Assert.Null(result.ErrorCode);
        Assert.Single(result.Items);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.PaymentRequired, "CATALOG_AI_BALANCE_EXHAUSTED")]
    [InlineData(HttpStatusCode.TooManyRequests, "CATALOG_AI_RATE_LIMITED")]
    [InlineData(HttpStatusCode.BadGateway, "CATALOG_AI_UNAVAILABLE")]
    public async Task Completer_ReportsProviderFailures_WithTheCatalogCodes(HttpStatusCode status, string expectedCode)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(status));
        var completer = new DeepSeekCatalogQuestionCompleter(new HttpClient(handler), Options());

        var result = await completer.CompleteAsync(CompletionRequest(), default);

        Assert.Equal(expectedCode, result.ErrorCode);
        Assert.Empty(result.Items);
    }

    [Fact]
    public async Task Completer_AnAnswerThatIsNotTheItemsShape_IsInvalidOutput()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok("""{"unexpected":true}"""));
        var completer = new DeepSeekCatalogQuestionCompleter(new HttpClient(handler), Options());

        var result = await completer.CompleteAsync(CompletionRequest(), default);

        Assert.Equal("CATALOG_AI_INVALID_OUTPUT", result.ErrorCode);
    }

    // ---- reviewer ----

    private static CatalogReviewQuestion ReviewQuestion(string explanation = "Third person singular takes the s form.") =>
        new(1, "She ____ here.", "Grammar", "A2", [new("A", "live"), new("B", "lives")], ["B"], explanation, null);

    private const string Solved = """{"solutions":[{"questionId":1,"answerOptionKeys":["B"],"ambiguous":false,"rationale":"Third person.","suggestedCefr":"A2"}]}""";
    private const string Critiqued = """{"checks":[{"questionId":1,"explanationSupported":true,"problem":"","classificationSupported":true,"classificationProblem":""}]}""";

    [Fact]
    public async Task Reviewer_RunsTwoPasses_AndTheSolverNeverSeesTheProposedExplanation()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(Solved), _ => DeepSeekReplies.Ok(Critiqued));
        var reviewer = new DeepSeekCatalogReviewer(new HttpClient(handler), Options());

        var result = await reviewer.ReviewAsync([ReviewQuestion()]);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal(CatalogAiReviewVersion.Current, result.PromptVersion);
        Assert.Equal("deepseek-flash", result.Model);
        Assert.Empty(result.Findings);
        Assert.Equal(2, handler.Requests.Count);
        Assert.DoesNotContain("Third person singular takes the s form.", handler.Requests[0].Body);
        Assert.Contains("Third person singular takes the s form.", handler.Requests[1].Body);
        Assert.Contains("blindSolution", handler.Requests[1].Body);
        Assert.Equal("disabled", Thinking(handler, 0));
    }

    [Fact]
    public async Task Reviewer_ReportsADisagreementWithTheProposedKey()
    {
        const string solvedDifferently = """{"solutions":[{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"rationale":"Because.","suggestedCefr":"A2"}]}""";
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(solvedDifferently), _ => DeepSeekReplies.Ok(Critiqued));
        var reviewer = new DeepSeekCatalogReviewer(new HttpClient(handler), Options());

        var result = await reviewer.ReviewAsync([ReviewQuestion()]);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Contains(result.Findings, f => f.Code == "AI_ANSWER_DISAGREEMENT" && f.Field == "questions.1.options");
    }

    [Fact]
    public async Task Reviewer_AFailedPass_ReportsTheCodeAndKeepsTheFindingsEmpty()
    {
        var denied = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.Unauthorized));
        var critiqueDown = new ScriptedHandler(_ => DeepSeekReplies.Ok(Solved), DeepSeekReplies.Status(HttpStatusCode.ServiceUnavailable));

        var first = await new DeepSeekCatalogReviewer(new HttpClient(denied), Options()).ReviewAsync([ReviewQuestion()]);
        var second = await new DeepSeekCatalogReviewer(new HttpClient(critiqueDown), Options()).ReviewAsync([ReviewQuestion()]);

        Assert.Equal("Failed", first.ExecutionStatus);
        Assert.Equal("CATALOG_AI_ACCESS_DENIED", first.ErrorCode);
        Assert.Single(denied.Requests);
        Assert.Equal("Failed", second.ExecutionStatus);
        Assert.Equal("CATALOG_AI_UNAVAILABLE", second.ErrorCode);
        Assert.Empty(second.Findings);
    }

    [Theory]
    [InlineData("this is not json")]
    [InlineData("""{"solutions":[]}""")]
    [InlineData("""{"solutions":[{"questionId":1,"answerOptionKeys":["Z"],"ambiguous":false,"rationale":"x"}]}""")]
    public async Task Reviewer_AnUnusableSolution_IsAnInvalidReview(string content)
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(content));

        var result = await new DeepSeekCatalogReviewer(new HttpClient(handler), Options()).ReviewAsync([ReviewQuestion()]);

        Assert.Equal("Failed", result.ExecutionStatus);
        Assert.Equal("CATALOG_AI_INVALID_REVIEW", result.ErrorCode);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task Reviewer_AnUnreadableEnvelope_IsAnInvalidReview_AsOnTheOtherProvider()
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(HttpStatusCode.OK, "{}"));

        var result = await new DeepSeekCatalogReviewer(new HttpClient(handler), Options()).ReviewAsync([ReviewQuestion()]);

        Assert.Equal("CATALOG_AI_INVALID_REVIEW", result.ErrorCode);
    }

    [Fact]
    public async Task Reviewer_WithoutAKeyOrWithNoQuestions_SendsNothing()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(Solved));

        var notConfigured = await new DeepSeekCatalogReviewer(new HttpClient(handler), Options(o => o.ApiKey = "")).ReviewAsync([ReviewQuestion()]);
        var empty = await new DeepSeekCatalogReviewer(new HttpClient(handler), Options()).ReviewAsync([]);

        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", notConfigured.ErrorCode);
        Assert.Equal("Succeeded", empty.ExecutionStatus);
        Assert.Empty(empty.Findings);
        Assert.Empty(handler.Requests);
    }

    // ---- placement feedback ----

    private static PlacementReviewItem Answered(long id) => new(id, 1, "Grammar", "Choose a verb.", "SingleChoice", "A1",
        [new("A", "is"), new("B", "are")], ["A"], ["A"], JsonSerializer.Deserialize<JsonElement>("{}"), 1, 1, null, false, null);

    private static AdaptivePlacementResult PlacementResult() => new(1, 1, DateTimeOffset.UtcNow, "Completed", "Converged",
        "Estimated", "A2", 5, 8, "adaptive-v1", []);

    private const string Feedback = """
        {"summary":"A useful starting point.","strengths":["Correct verb agreement."],"practiceSuggestions":["Practise plural subjects."],
         "evidence":[{"itemId":1,"observation":"The selected verb agrees with the subject."}]}
        """;

    [Fact]
    public async Task Feedback_ReturnsTheSummary_WhenItCitesAnAnsweredQuestion()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(Feedback));
        var generator = new DeepSeekPlacementFeedbackGenerator(new HttpClient(handler), Options());

        var result = await generator.GenerateAsync(PlacementResult(), [Answered(1)], "en", default);

        Assert.Null(result.ErrorCode);
        Assert.Equal("deepseek-flash", result.Model);
        Assert.Equal("A useful starting point.", result.Content!.Summary);
        Assert.Equal("disabled", Thinking(handler));
        Assert.Contains("OUTPUT_LANGUAGE=en", handler.Body(0).GetProperty("messages")[0].GetProperty("content").GetString());
    }

    [Fact]
    public async Task Feedback_ASummaryThatCitesAnUnknownQuestion_IsInvalid()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(Feedback.Replace("\"itemId\":1", "\"itemId\":99")));
        var generator = new DeepSeekPlacementFeedbackGenerator(new HttpClient(handler), Options());

        var result = await generator.GenerateAsync(PlacementResult(), [Answered(1)], "en", default);

        Assert.Null(result.Content);
        Assert.Equal("ADAPTIVE_AI_INVALID_RESULT", result.ErrorCode);
    }

    [Theory]
    [InlineData(HttpStatusCode.ServiceUnavailable, "ADAPTIVE_AI_FAILED")]
    [InlineData(HttpStatusCode.Unauthorized, "ADAPTIVE_AI_FAILED")]
    [InlineData(HttpStatusCode.PaymentRequired, "ADAPTIVE_AI_FAILED")]
    public async Task Feedback_AProviderFailure_IsAFailedRequest(HttpStatusCode status, string expectedCode)
    {
        var handler = new ScriptedHandler(DeepSeekReplies.Status(status));
        var generator = new DeepSeekPlacementFeedbackGenerator(new HttpClient(handler), Options());

        var result = await generator.GenerateAsync(PlacementResult(), [Answered(1)], "en", default);

        Assert.Null(result.Content);
        Assert.Equal(expectedCode, result.ErrorCode);
    }

    [Fact]
    public async Task Feedback_UnreadableOrCutOffAnswers_AreInvalidResults()
    {
        foreach (var reply in new[] { DeepSeekReplies.Ok("not json"), DeepSeekReplies.Ok(Feedback, "length"), DeepSeekReplies.Json(HttpStatusCode.OK, "{}") })
        {
            var handler = new ScriptedHandler(_ => reply);
            var result = await new DeepSeekPlacementFeedbackGenerator(new HttpClient(handler), Options())
                .GenerateAsync(PlacementResult(), [Answered(1)], "en", default);
            Assert.Equal("ADAPTIVE_AI_INVALID_RESULT", result.ErrorCode);
        }
    }

    [Fact]
    public async Task Feedback_WithoutAKey_IsNotConfigured_AndSendsNothing()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(Feedback));

        var result = await new DeepSeekPlacementFeedbackGenerator(new HttpClient(handler), Options(o => o.ApiKey = ""))
            .GenerateAsync(PlacementResult(), [Answered(1)], "en", default);

        Assert.Equal("ADAPTIVE_AI_NOT_CONFIGURED", result.ErrorCode);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Feedback_AnInvalidBaseUrl_IsNotConfigured()
    {
        var handler = new ScriptedHandler(_ => DeepSeekReplies.Ok(Feedback));

        var result = await new DeepSeekPlacementFeedbackGenerator(new HttpClient(handler), Options(o => o.BaseUrl = "http://api.example.com"))
            .GenerateAsync(PlacementResult(), [Answered(1)], "en", default);

        Assert.Equal("ADAPTIVE_AI_NOT_CONFIGURED", result.ErrorCode);
        Assert.Empty(handler.Requests);
    }
}
