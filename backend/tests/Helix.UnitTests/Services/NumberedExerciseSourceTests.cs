using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

public sealed class NumberedExerciseSourceTests
{
    private static string Item(int number, bool keyed = true) =>
        $"Question {number}. Choose the correct answer for example {number}.\nA. first\nB. second\nC. third\nD. fourth\n"
        + (keyed ? "Answer: D\nExplanation: The source specifies fourth.\nDetail label: Example\nContext topic: Tests\n" : "");
    private static ExtractedExerciseQuestion Question(int number) => new("SingleChoice",
        $"Choose the correct answer for example {number}.", "", [new("A", "first"), new("B", "second"), new("C", "third"), new("D", "fourth")],
        ["D"], "ai", null, null, 1);
    private static ExerciseExtractionRequest Request(string source) => new([new(1, source)], [], 200);

    [Fact]
    public async Task Forty_explicit_keyed_questions_are_copied_exactly_without_any_model_call()
    {
        var source = string.Join("\n", Enumerable.Range(211, 40).Select(n => Item(n)));
        using var http = new HttpClient(new Responses(_ => throw new InvalidOperationException("AI must not be called")));
        var extractor = new GeminiExerciseQuestionExtractor(http, Options.Create(new GeminiOptions()));
        for (var run = 0; run < 3; run++)
        {
            var result = await extractor.ExtractAsync(Request(source), default);
            Assert.Null(result.ErrorCode); Assert.False(result.Partial); Assert.Equal(40, result.ExpectedQuestionCount);
            Assert.Equal(Enumerable.Range(211, 40).Select(n => Question(n).Prompt), result.Questions.Select(q => q.Prompt));
            Assert.All(result.Questions, q => { Assert.Equal("document", q.AnswerSource); Assert.Equal(["D"], q.AcceptedAnswers); Assert.Equal(4, q.Options!.Count); });
            var mapped = ExerciseExtraction.Map(result.Questions, [], [new(1, source, "text", [], "")], 1);
            Assert.Equal(40, mapped.Count); Assert.All(mapped, q => Assert.Equal("source", q.AnswerOrigin));
        }
    }

    [Fact]
    public async Task Missing_numbered_question_is_recovered_and_restored_to_source_order()
    {
        var calls = 0;
        using var http = new HttpClient(new Responses(_ => Output(++calls == 1 ? [Question(211), Question(213)] : [Question(212)])));
        var result = await new GeminiExerciseQuestionExtractor(http, Options.Create(new GeminiOptions { ApiKey = "test" }))
            .ExtractAsync(Request(string.Join("\n", Enumerable.Range(211, 3).Select(n => Item(n, false)))), default);
        Assert.Null(result.ErrorCode); Assert.Equal(2, calls); Assert.Equal(3, result.ExpectedQuestionCount);
        Assert.Equal(Enumerable.Range(211, 3).Select(n => Question(n).Prompt), result.Questions.Select(q => q.Prompt));
    }

    [Fact]
    public async Task Incomplete_second_pass_cannot_report_a_successful_partial_import()
    {
        using var http = new HttpClient(new Responses(_ => Output([Question(211)])));
        var result = await new GeminiExerciseQuestionExtractor(http, Options.Create(new GeminiOptions { ApiKey = "test" }))
            .ExtractAsync(Request(Item(211, false) + Item(212, false)), default);
        Assert.Equal("EXERCISE_AI_INVALID_OUTPUT", result.ErrorCode); Assert.Empty(result.Questions);
    }

    [Fact]
    public void Invalid_keys_are_rejected_and_wrapped_options_are_preserved()
    {
        Assert.Null(NumberedExerciseSource.ReadKeyedChoices(NumberedExerciseSource.Inventory(Request(Item(1).Replace("Answer: D", "Answer: H")))));
        var wrapped = NumberedExerciseSource.ReadKeyedChoices(NumberedExerciseSource.Inventory(Request(Item(1).Replace("B. second", "continued option text\nB. second"))));
        Assert.Equal("first\ncontinued option text", Assert.Single(wrapped!).Options![0].Text);
    }

    // A worksheet whose levels are headed "Grammar: Level A1" is as plain as one headed "Level A1": every question has its key,
    // so it is copied exactly, without asking the AI.
    [Fact]
    public async Task Skill_level_headings_are_titles_so_a_keyed_worksheet_is_copied_without_any_model_call()
    {
        var source = "Grammar: Level A1\n2 questions. Focus: some / any.\n" + Item(1) + Item(2)
            + "Grammar: Level A2\n1 question. Focus: modal verbs.\n" + Item(3);
        using var http = new HttpClient(new Responses(_ => throw new InvalidOperationException("AI must not be called")));
        var result = await new GeminiExerciseQuestionExtractor(http, Options.Create(new GeminiOptions()))
            .ExtractAsync(Request(source), default);

        Assert.Null(result.ErrorCode); Assert.Equal(3, result.ExpectedQuestionCount);
        Assert.Equal(new[] { 1, 2, 3 }.Select(n => Question(n).Prompt), result.Questions.Select(q => q.Prompt));
        Assert.All(result.Questions, q => { Assert.Equal("document", q.AnswerSource); Assert.Equal(["D"], q.AcceptedAnswers); });
        // Words before the first question that are not a heading still go through the context-aware AI reader.
        Assert.False(NumberedExerciseSource.Standalone(Request("Grammar: read the passage below first.\n" + Item(1))));
    }

    [Fact]
    public void Shared_passages_and_task_instructions_cannot_be_dropped_by_the_direct_reader()
    {
        Assert.False(NumberedExerciseSource.Standalone(Request("Read the passage and choose TWO answers.\nA passage shared by all questions.\n" + Item(211))));
        Assert.True(NumberedExerciseSource.Standalone(Request("Level A1\n10 questions. Focus: vocabulary.\n" + Item(211))));
        Assert.Null(NumberedExerciseSource.ReadKeyedChoices(NumberedExerciseSource.Inventory(Request(Item(211) + "Read this passage for the next section.\n" + Item(212)))));
    }

    [Fact]
    public async Task Word_chunk_boundaries_preserve_headers_and_all_forty_questions()
    {
        var source = string.Join("\n", Enumerable.Range(211, 40).Select(n => Item(n)));
        using var data = new MemoryStream();
        using (var archive = new ZipArchive(data, ZipArchiveMode.Create, leaveOpen: true))
        {
            using (var types = new StreamWriter(archive.CreateEntry("[Content_Types].xml").Open(), Encoding.UTF8))
                types.Write("""<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>""");
            using var writer = new StreamWriter(archive.CreateEntry("word/document.xml").Open(), Encoding.UTF8);
            XNamespace w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
            writer.Write(new XDocument(new XElement(w + "document", new XElement(w + "body",
                source.Split('\n').Select(line => new XElement(w + "p", new XElement(w + "r", new XElement(w + "t", line))))))).ToString());
        }
        var pages = await new ExerciseSourceReader(null!, null!).ReadAsync(data.ToArray(), "test.docx", default);
        Assert.True(pages.Count > 1);
        var request = new ExerciseExtractionRequest(pages.Select(p => new ExerciseExtractionSource(p.Number, p.Text)).ToArray(), [], 200);
        Assert.Equal(40, NumberedExerciseSource.ReadKeyedChoices(NumberedExerciseSource.Inventory(request))!.Count);
    }
    private static HttpResponseMessage Output(ExtractedExerciseQuestion[] questions) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(JsonSerializer.Serialize(new { candidates = new[] { new { finishReason = "STOP",
            content = new { parts = new[] { new { text = JsonSerializer.Serialize(new { questions, partial = false }) } } } } } }), Encoding.UTF8, "application/json")
    };
    private sealed class Responses(Func<HttpRequestMessage, HttpResponseMessage> response) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => Task.FromResult(response(request));
    }
}
