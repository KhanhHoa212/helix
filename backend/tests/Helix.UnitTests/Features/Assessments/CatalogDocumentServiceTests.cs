using System.IO.Compression;
using System.Net;
using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Writer;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogDocumentServiceTests
{
    [Fact]
    public void Read_TextSource_PreservesContentAndDeterministicSections()
    {
        var text = "Present continuous describes temporary actions.\n" + new string('a', 7000);
        var result = new CatalogDocumentReader().Read(Encoding.UTF8.GetBytes(text), "lesson.md", default);
        Assert.Equal(2, result.Segments.Count);
        Assert.Equal(text.Trim(), string.Concat(result.Segments.Select(s => s.Text)));
        Assert.All(result.Segments, s => Assert.Null(s.PageNumber));
    }

    [Fact]
    public void Read_ImageOnlyPdf_RejectsInsteadOfClaimingOcrOrEmptySuccess()
    {
        var builder = new PdfDocumentBuilder(); builder.AddPage(PageSize.A4);
        var error = Assert.Throws<ConflictException>(() => new CatalogDocumentReader().Read(builder.Build(), "scan.pdf", default));
        Assert.Equal("CATALOG_DOCUMENT_SCAN_UNSUPPORTED", error.Code);
    }

    [Fact]
    public void Read_Docx_ReusesSafePackageReaderWithoutRunningMentorQuestionParser()
    {
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, true))
        {
            void Add(string name, string text) { using var writer = new StreamWriter(zip.CreateEntry(name).Open(), new UTF8Encoding(false)); writer.Write(text); }
            Add("[Content_Types].xml", "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>");
            Add("word/document.xml", "<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>The school library opens every weekday at eight.</w:t></w:r></w:p></w:body></w:document>");
        }
        var result = new CatalogDocumentReader().Read(buffer.ToArray(), "source.docx", default);
        Assert.Contains("The school library", result.Segments.Single().Text);
        Assert.Contains("CATALOG_DOCX_TEXT_ONLY", result.Warnings);
    }

    [Theory]
    [InlineData("source.exe")]
    [InlineData("source.doc")]
    public void Read_UnsupportedFormat_Rejects(string name)
    {
        var error = Assert.Throws<ConflictException>(() => new CatalogDocumentReader().Read(Encoding.UTF8.GetBytes("Unsupported source document"), name, default));
        Assert.Equal("CATALOG_DOCUMENT_FORMAT", error.Code);
    }

    private sealed class Responses(params string[] replies) : HttpMessageHandler
    {
        public List<string> Requests { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(await request.Content!.ReadAsStringAsync(ct));
            var inner = replies[Requests.Count - 1];
            var wrapped = System.Text.Json.JsonSerializer.Serialize(new { candidates = new[] { new { content = new { parts = new[] { new { text = inner } } } } } });
            return new(HttpStatusCode.OK) { Content = new StringContent(wrapped, Encoding.UTF8, "application/json") };
        }
    }

    [Fact]
    public async Task ReviewAsync_BlindSolveThenExplanationCritique_KeepsKeyOutOfFirstPassAndFlagsUnsupportedReasoning()
    {
        var http = new Responses("""{"solutions":[{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"rationale":"Present continuous","suggestedCefr":"A2"}]}""",
            """{"checks":[{"questionId":1,"explanationSupported":false,"problem":"The proposed rule is not supported.","classificationSupported":true,"classificationProblem":""}]}""");
        var service = new GeminiCatalogReviewer(new HttpClient(http), Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));
        var result = await service.ReviewAsync([new(1, "Today she ____ at home.", "Grammar", "A2",
            [new("A", "is studying"), new("B", "study")], ["A"], "SECRET_PROPOSED_EXPLANATION", null)]);
        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal(2, http.Requests.Count);
        Assert.DoesNotContain("SECRET_PROPOSED_EXPLANATION", http.Requests[0]);
        Assert.Contains("SECRET_PROPOSED_EXPLANATION", http.Requests[1]);
        Assert.Contains(result.Findings, f => f.Code == "AI_EXPLANATION_UNSUPPORTED");
    }

    [Fact]
    public async Task ReviewAsync_MissingProviderConfiguration_FailsClosedWithoutInventingSuccess()
    {
        var service = new GeminiCatalogReviewer(new HttpClient(new Responses()), Options.Create(new GeminiOptions()));
        var result = await service.ReviewAsync([]);
        Assert.Equal("Failed", result.ExecutionStatus);
        Assert.Equal("CATALOG_AI_NOT_CONFIGURED", result.ErrorCode);
    }

    [Theory]
    [InlineData("{\"solutions\":[null]}", "{}")]
    [InlineData("{\"solutions\":[{\"questionId\":1,\"answerOptionKeys\":[\"A\"],\"ambiguous\":false,\"rationale\":\"Present continuous\"}]}", "{\"checks\":[null]}")]
    [InlineData("{\"solutions\":[{\"questionId\":1,\"answerOptionKeys\":[\"A\",\"A\"],\"ambiguous\":false,\"rationale\":\"Present continuous\"}]}", "{}")]
    public async Task ReviewAsync_MalformedProviderMembers_ReturnsFailureInsteadOfThrowing(string solution, string critique)
    {
        var service = new GeminiCatalogReviewer(new HttpClient(new Responses(solution,critique)), Options.Create(new GeminiOptions { ApiKey="synthetic-test-only" }));
        var result = await service.ReviewAsync([new(1,"Look! Sara ____ now.","Grammar","A2",[new("A","is reading"),new("B","reads")],["A"],"An action happening now.",null)]);
        Assert.Equal("Failed",result.ExecutionStatus);
        Assert.Equal("CATALOG_AI_INVALID_REVIEW",result.ErrorCode);
        Assert.Empty(result.Findings);
    }
    [Fact]
    public async Task ReviewAsync_WrongSkill_ReportsClassificationWarning()
    {
        var http = new Responses(
            """{"solutions":[{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"rationale":"An earlier past event uses past perfect.","suggestedCefr":"B1"}]}""",
            """{"checks":[{"questionId":1,"explanationSupported":true,"problem":"","classificationSupported":false,"classificationProblem":"The question asks for listening comprehension details, not Grammar."}]}""");
        var service = new GeminiCatalogReviewer(new HttpClient(http), Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));
        var result = await service.ReviewAsync([new(1, "By the time I arrived, the film ____.", "Grammar", "B1",
            [new("A", "had started"), new("B", "has started")], ["A"], "The film started before arrival.", null)]);
        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal("catalog-blind-explanation-classification-v6", result.PromptVersion);
        Assert.Contains("Grammar", http.Requests[1]);
        Assert.DoesNotContain("Objective", http.Requests[1], StringComparison.OrdinalIgnoreCase);
        Assert.Contains(result.Findings, finding => finding.Code == "AI_CLASSIFICATION_MISMATCH" &&
            finding.Field == "questions.1.skillCode" && finding.Severity == "warning");
    }

    private sealed class ReviewHttpFailure(HttpStatusCode status, bool failCritique) : HttpMessageHandler
    {
        public int Calls { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            if (!failCritique || Calls == 2)
                return Task.FromResult(new HttpResponseMessage(status));
            var solution = """{"solutions":[{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"rationale":"An action happening now."}]}""";
            var body = System.Text.Json.JsonSerializer.Serialize(new { candidates = new[] {
                new { content = new { parts = new[] { new { text = solution } } } } } });
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) {
                Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }

    [Theory]
    [InlineData(429, "CATALOG_AI_RATE_LIMITED", false)]
    [InlineData(429, "CATALOG_AI_RATE_LIMITED", true)]
    [InlineData(503, "CATALOG_AI_UNAVAILABLE", false)]
    [InlineData(503, "CATALOG_AI_UNAVAILABLE", true)]
    [InlineData(500, "CATALOG_AI_UNAVAILABLE", false)]
    [InlineData(500, "CATALOG_AI_UNAVAILABLE", true)]
    [InlineData(401, "CATALOG_AI_ACCESS_DENIED", false)]
    [InlineData(401, "CATALOG_AI_ACCESS_DENIED", true)]
    [InlineData(403, "CATALOG_AI_ACCESS_DENIED", false)]
    [InlineData(403, "CATALOG_AI_ACCESS_DENIED", true)]
    [InlineData(404, "CATALOG_AI_MODEL_UNAVAILABLE", false)]
    [InlineData(404, "CATALOG_AI_MODEL_UNAVAILABLE", true)]
    [InlineData(400, "CATALOG_AI_REQUEST_FAILED", false)]
    [InlineData(400, "CATALOG_AI_REQUEST_FAILED", true)]
    public async Task ReviewAsync_ProviderHttpFailure_ReportsActionableFailureWithoutRetryingOrContentFindings(
        int status, string expectedCode, bool failCritique)
    {
        var http = new ReviewHttpFailure((HttpStatusCode)status, failCritique);
        var service = new GeminiCatalogReviewer(new HttpClient(http), Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only" }));
        var result = await service.ReviewAsync([new(1, "Look! She ____ now.", "Grammar", "A2",
            [new("A", "is reading"), new("B", "reads")], ["A"], "An action happening now.", null)]);
        Assert.Equal("Failed", result.ExecutionStatus);
        Assert.Equal(expectedCode, result.ErrorCode);
        Assert.Empty(result.Findings);
        Assert.Equal(failCritique ? 2 : 1, http.Calls);
    }

}
