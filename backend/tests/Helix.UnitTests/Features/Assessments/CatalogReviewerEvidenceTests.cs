using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.Assessments;

// Text pulled out of a Word file keeps double spaces, curly quotes and numbered blanks. The AI reviewer returns its
// evidence quotation tidied, so comparing raw text flagged correct evidence on every question of a passage. The words
// are compared instead, a fabricated or altered quotation is still reported, and older cached quote warnings are not reused.
public sealed class CatalogReviewerEvidenceTests
{
    // Typical extracted passage: irregular double spaces, a curly apostrophe and a numbered blank.
    private const string Source =
        "Throughout the world there are different  ways for people to greet each other.  In much of the world, a handshake  is the " +
        "(28) _  form of welcoming. People don’t always agree on the “right” way.";

    private sealed class Responses(params string[] replies) : HttpMessageHandler
    {
        private int next;
        public List<string> Requests { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(await request.Content!.ReadAsStringAsync(ct));
            var wrapped = JsonSerializer.Serialize(new { candidates = new[] { new { content = new { parts = new[] { new { text = replies[next++] } } } } } });
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(wrapped, Encoding.UTF8, "application/json") };
        }
    }

    private static async Task<(CatalogAiCheckResult Result, Responses Http)> Review(string quote)
    {
        var solution = JsonSerializer.Serialize(new
        {
            solutions = new[] { new { questionId = 1, answerOptionKeys = new[] { "A" }, ambiguous = false, evidenceQuote = quote, rationale = "The passage says so.", suggestedCefr = "A2" } }
        });
        const string critique = """{"checks":[{"questionId":1,"explanationSupported":true,"problem":"","classificationSupported":true,"classificationProblem":""}]}""";
        var http = new Responses(solution, critique);
        var reviewer = new GeminiCatalogReviewer(new HttpClient(http), Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));
        var result = await reviewer.ReviewAsync([new(1, "Question 28:", "Reading", "A2",
            [new("A", "common"), new("B", "rare")], ["A"], "The passage states it.", Source)]);
        Assert.Equal("Succeeded", result.ExecutionStatus);
        return (result, http);
    }

    private static async Task<IReadOnlyList<CatalogQualityFinding>> ReviewWithQuote(string quote) => (await Review(quote)).Result.Findings;

    [Theory]
    [InlineData("Throughout the world there are different ways for people to greet each other.")] // single spaces
    [InlineData("THROUGHOUT THE WORLD THERE ARE DIFFERENT WAYS")] // case
    [InlineData("a handshake is the (28) form of welcoming")] // blank written without the underscore and spacing
    [InlineData("People don't always agree on the \"right\" way")] // straight quotes for curly ones
    [InlineData("Throughout the world ... a handshake is the")] // skips text with an ellipsis
    [InlineData("Throughout the world … form of welcoming")] // skips text with the ellipsis character
    [InlineData("28")] // too short to judge
    public async Task QuotationThatMatchesTheWords_IsNotReported(string quote) =>
        Assert.DoesNotContain(await ReviewWithQuote(quote), f => f.Code == "AI_UNVERIFIED_QUOTE");

    [Theory]
    [InlineData("Everyone must bow when greeting a guest.")] // not in the source
    [InlineData("a handshake is the rare form of welcoming")] // one word altered
    [InlineData("Throughout the world ... everyone must bow")] // one fragment is not in the source
    public async Task FabricatedOrAlteredQuotation_IsStillReported(string quote) =>
        Assert.Contains(await ReviewWithQuote(quote), f => f.Code == "AI_UNVERIFIED_QUOTE" && f.Field == "questions.1.source");

    [Fact]
    public async Task ReviewerPrompt_AsksForAnExactQuotation_AndUsesTheCurrentVersion()
    {
        var (result, http) = await Review("a handshake is the");

        Assert.Equal("catalog-blind-explanation-classification-v6", result.PromptVersion);
        Assert.Equal(CatalogAiReviewVersion.Current, result.PromptVersion);
        Assert.Contains("copied exactly from sourceText", http.Requests[0]);
    }

    [Fact]
    public void CachedCheckFromBeforeV6_KeepsOtherAiFindings_ButNotTheOldStrictQuoteWarning()
    {
        var cached = new ContentQualityCheck { PromptVersion = "catalog-blind-explanation-classification-v5" };
        CatalogQualityFinding[] findings =
        [
            new("AI_UNVERIFIED_QUOTE", "warning", "quote", null, "questions.1.source"),
            new("AI_ANSWER_DISAGREEMENT", "warning", "differs", null, "questions.1.options"),
            new("MISSING_EXPLANATION", "warning", "not an AI finding", null, "questions.1")
        ];

        var reusable = CatalogReviewReader.ReusableAiFindings(cached, findings);

        Assert.Equal(["AI_ANSWER_DISAGREEMENT"], reusable.Select(f => f.Code));
    }

    [Fact]
    public void CachedCheckFromV6_KeepsItsQuoteWarning_BecauseItCameFromTheTolerantMatcher()
    {
        var cached = new ContentQualityCheck { PromptVersion = CatalogAiReviewVersion.Current };
        CatalogQualityFinding[] findings = [new("AI_UNVERIFIED_QUOTE", "warning", "quote", null, "questions.1.source")];

        Assert.Single(CatalogReviewReader.ReusableAiFindings(cached, findings));
    }

    [Theory]
    [InlineData("The  handshake\n is   common.", "the handshake is common", true)]
    [InlineData("It’s a “quote”", "It's a \"quote\"", true)]
    [InlineData("alpha beta gamma", "alpha delta", false)]
    public void IsSupportedBy_ComparesWordsNotTypography(string source, string quotation, bool expected) =>
        Assert.Equal(expected, CatalogEvidenceText.IsSupportedBy(source, quotation));
}
