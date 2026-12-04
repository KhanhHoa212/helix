using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.Assessments;

// The prompts ask for {"solutions":[...]} and {"checks":[...]}, but the model sometimes returns only the array. Both
// shapes are read and go through the same coverage and content rules; any other shape still fails the review.
public sealed class CatalogReviewerReplyShapeTests
{
    private const string Solve1 = """{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"evidenceQuote":null,"rationale":"Now marks an action in progress.","suggestedCefr":"A2"}""";
    private const string Solve2 = """{"questionId":2,"answerOptionKeys":["B"],"ambiguous":false,"evidenceQuote":null,"rationale":"Every day marks a habit.","suggestedCefr":"A2"}""";
    private const string Check1 = """{"questionId":1,"explanationSupported":false,"problem":"The rule is wrong.","classificationSupported":true,"classificationProblem":""}""";
    private const string Check2 = """{"questionId":2,"explanationSupported":true,"problem":"","classificationSupported":false,"classificationProblem":"This is Vocabulary."}""";
    private const string ValidSolutions = $"[{Solve1},{Solve2}]";
    private const string ValidChecks = $"[{Check1},{Check2}]";
    private const string WrappedSolutions = $$"""{"solutions":{{ValidSolutions}}}""";
    private const string WrappedChecks = $$"""{"checks":{{ValidChecks}}}""";

    [Theory]
    [InlineData(true, true)]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task ReviewAsync_WrappedOrBareArrayReply_ReadsTheSameFindings(bool wrapSolutions, bool wrapChecks)
    {
        var http = new ByPass(Shape("solutions", ValidSolutions, wrapSolutions), Shape("checks", ValidChecks, wrapChecks));

        var result = await Review(http);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Null(result.ErrorCode);
        Assert.Equal(1, http.SolveCalls);
        Assert.Equal(1, http.CritiqueCalls);
        Assert.Equal(
            ["AI_ANSWER_DISAGREEMENT questions.2.options", "AI_EXPLANATION_UNSUPPORTED questions.1.explanation",
                "AI_CLASSIFICATION_MISMATCH questions.2.skillCode"],
            result.Findings.Select(f => $"{f.Code} {f.Field}"));
    }

    public static TheoryData<string, bool> InvalidSolutions() => InBothShapes(
        "[]",
        $"[{Solve1}]", // question 2 is missing
        $"[{Solve1},{Solve1}]", // question 1 twice
        $"[{Solve1},{Solve2},{Solve2}]", // one entry too many
        $"[{Solve1},{Solve2.Replace("\"questionId\":2", "\"questionId\":99")}]", // a question that was not asked
        $"[{Solve1},{Solve2.Replace("[\"B\"]", "[\"Z\"]")}]", // an option the question does not have
        $"[{Solve1},{Solve2.Replace("[\"B\"]", "[\"B\",\"B\"]")}]",
        $"[{Solve1},{Solve2.Replace("[\"B\"]", "null")}]",
        $"[{Solve1},{Solve2.Replace("Every day marks a habit.", "  ")}]",
        $"[{Solve1},null]",
        $"[{Solve1},\"B\"]",
        ValidChecks); // the answer meant for the other pass

    [Theory]
    [MemberData(nameof(InvalidSolutions))]
    public async Task ReviewAsync_SolutionsBreakARule_FailsClosedInEitherShape(string solutions, bool wrap)
    {
        var http = new ByPass(Shape("solutions", solutions, wrap), WrappedChecks);

        var result = await Review(http);

        AssertFailedClosed(result);
        Assert.Equal(0, http.CritiqueCalls);
    }

    public static TheoryData<string, bool> InvalidChecks() => InBothShapes(
        "[]",
        $"[{Check1}]", // question 2 is missing
        $"[{Check1},{Check1}]", // question 1 twice
        $"[{Check1},{Check2},{Check2}]", // one entry too many
        $"[{Check1},{Check2.Replace("\"questionId\":2", "\"questionId\":99")}]", // a question that was not asked
        $"[{Check1},{Check2.Replace(",\"classificationSupported\":false", "")}]",
        $"[{Check1},{Check2.Replace("\"classificationSupported\":false", "\"classificationSupported\":null")}]",
        $"[{Check1},null]",
        $"[{Check1},\"B\"]",
        ValidSolutions); // the answer meant for the other pass

    [Theory]
    [MemberData(nameof(InvalidChecks))]
    public async Task ReviewAsync_ChecksBreakARule_FailsClosedInEitherShape(string checks, bool wrap)
    {
        var http = new ByPass(WrappedSolutions, Shape("checks", checks, wrap));

        var result = await Review(http);

        AssertFailedClosed(result);
        Assert.NotEqual(0, http.CritiqueCalls);
    }

    // NAME, VALID and FIRST stand for the pass's wrapper name, its valid array and the first entry of that array.
    public static TheoryData<string> UnsupportedShapes() => new(
        "{}",
        """{"items":VALID}""",
        """{"NAME":null}""",
        """{"NAME":FIRST}""",
        "FIRST",
        "[VALID]",
        """[{"NAME":VALID}]""",
        "[FIRST,",
        "VALID and more text",
        "```json\nVALID\n```",
        "\"done\"",
        "42",
        "true",
        "null",
        "");

    [Theory]
    [MemberData(nameof(UnsupportedShapes))]
    public async Task ReviewAsync_UnsupportedSolveReplyShape_FailsClosed(string shape)
    {
        var http = new ByPass(Fill(shape, "solutions", ValidSolutions, Solve1), WrappedChecks);

        var result = await Review(http);

        AssertFailedClosed(result);
        Assert.Equal(0, http.CritiqueCalls);
    }

    [Theory]
    [MemberData(nameof(UnsupportedShapes))]
    public async Task ReviewAsync_UnsupportedCritiqueReplyShape_FailsClosed(string shape)
    {
        var http = new ByPass(WrappedSolutions, Fill(shape, "checks", ValidChecks, Check1));

        var result = await Review(http);

        AssertFailedClosed(result);
        Assert.NotEqual(0, http.CritiqueCalls);
    }

    private static string Shape(string name, string array, bool wrap) => wrap ? $$"""{"{{name}}":{{array}}}""" : array;

    private static string Fill(string shape, string name, string valid, string first) =>
        shape.Replace("NAME", name).Replace("VALID", valid).Replace("FIRST", first);

    private static TheoryData<string, bool> InBothShapes(params string[] arrays)
    {
        var data = new TheoryData<string, bool>();
        foreach (var array in arrays)
        {
            data.Add(array, true);
            data.Add(array, false);
        }
        return data;
    }

    // Question 2's proposed key is A while Solve2 answers B, so a valid solve pass already has a finding of its own.
    private static Task<CatalogAiCheckResult> Review(ByPass http) =>
        new GeminiCatalogReviewer(new HttpClient(http), Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }))
            .ReviewAsync(
            [
                new(1, "Look! Sara ____ a book now.", "Grammar", "A2", [new("A", "is reading"), new("B", "reads")], ["A"], "Now.", null),
                new(2, "Sara ____ a book every day.", "Grammar", "A2", [new("A", "reads"), new("B", "is reading")], ["A"], "A habit.", null)
            ]);

    private static void AssertFailedClosed(CatalogAiCheckResult result)
    {
        Assert.Equal("Failed", result.ExecutionStatus);
        Assert.Equal("CATALOG_AI_INVALID_REVIEW", result.ErrorCode);
        Assert.Empty(result.Findings);
    }

    // Replies by pass rather than by order, so the retry gets the same answer again, as the model does at temperature 0.
    private sealed class ByPass(string solve, string critique) : HttpMessageHandler
    {
        public int SolveCalls { get; private set; }
        public int CritiqueCalls { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var solving = (await request.Content!.ReadAsStringAsync(ct)).Contains("QUESTION_DATA", StringComparison.Ordinal);
            if (solving) SolveCalls++; else CritiqueCalls++;
            var body = JsonSerializer.Serialize(new
            {
                candidates = new[] { new { content = new { parts = new[] { new { text = solving ? solve : critique } } }, finishReason = "STOP" } }
            });
            return new(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        }
    }
}
