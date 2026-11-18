using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogDocumentCompletionTests
{
    private static CatalogQuestionInput MakeQuestion(
        string prompt = "She ____ here since 2020.",
        string? correctKey = "B",
        string rationale = "",
        string? cefr = null,
        QuestionType type = QuestionType.SingleChoice,
        string skill = "Grammar") =>
        new()
        {
            SkillAreaId = skill == "Reading" ? 3 : 1,
            SkillCode = skill,
            Type = type,
            Prompt = prompt,
            MaxPoints = 1,
            TargetCefr = cefr,
            Options =
            [
                new("A", "lives", 0, correctKey == "A"),
                new("B", "has lived", 1, correctKey == "B"),
                new("C", "lived", 2, correctKey == "C"),
                new("D", "living", 3, correctKey == "D")
            ],
            Explanation = new CatalogExplanation(rationale)
        };

    private static CatalogGeneratedProposal MakeStandaloneProposal(
        string id,
        long segmentId,
        CatalogQuestionInput q,
        string quote = "She ____ here since 2020.",
        string[]? warnings = null,
        string? answerEvidenceQuote = null) =>
        new(
            id,
            "question",
            q,
            null,
            [new(segmentId, quote)],
            warnings ?? [],
            answerEvidenceQuote);

    [Fact]
    public void SelectBatches_ExcludesCompleteQuestions_AndSplitsOver20PerDocument()
    {
        var proposals = new List<CatalogStoredProposal>();
        // 23 incomplete questions in doc 1 (p1..p23), 1 already complete question in doc 1 (p24),
        // 2 incomplete questions in doc 2 (p25..p26), and 1 discarded question in doc 1 (p27).
        for (var i = 1; i <= 23; i++)
        {
            proposals.Add(new(MakeStandaloneProposal($"p{i}", segmentId: 101, MakeQuestion($"Q{i}", correctKey: null))));
        }
        proposals.Add(new(MakeStandaloneProposal("p24", segmentId: 101, MakeQuestion("Complete", "B", "Lý do đã có", "B1"))));
        proposals.Add(new(MakeStandaloneProposal("p25", segmentId: 201, MakeQuestion("Doc2 Q1", "A", "", "A2"))));
        proposals.Add(new(MakeStandaloneProposal("p26", segmentId: 201, MakeQuestion("Doc2 Q2", null, "", null))));
        proposals.Add(new(MakeStandaloneProposal("p27", segmentId: 101, MakeQuestion("Discarded", null)), Discarded: true));

        var segToDoc = new Dictionary<long, long> { [101] = 10, [201] = 20 };
        var sourcesByDoc = new Dictionary<long, IReadOnlyList<CatalogGenerationSource>>
        {
            [10] = [new(101, 10, "Page 1", "Doc 1 source")],
            [20] = [new(201, 20, "Page 1", "Doc 2 source")]
        };

        var batches = CatalogCompletionPlanner.SelectBatches(proposals, segToDoc, sourcesByDoc);

        Assert.Equal(3, batches.Count);
        Assert.Equal(10, batches[0].DocumentId);
        Assert.Equal(20, batches[0].Items.Count);
        Assert.Equal("p1#0", batches[0].Items[0].ItemKey);
        Assert.Equal("p20#0", batches[0].Items[^1].ItemKey);

        Assert.Equal(10, batches[1].DocumentId);
        Assert.Equal(3, batches[1].Items.Count);
        Assert.Equal("p21#0", batches[1].Items[0].ItemKey);
        Assert.Equal("p23#0", batches[1].Items[^1].ItemKey);

        Assert.Equal(20, batches[2].DocumentId);
        Assert.Equal(2, batches[2].Items.Count);
        Assert.Equal("p25#0", batches[2].Items[0].ItemKey);
        Assert.False(batches[2].Items[0].Needs.Answer);
        Assert.True(batches[2].Items[0].Needs.Explanation);
        Assert.False(batches[2].Items[0].Needs.Cefr);
        Assert.NotNull(batches[2].Items[0].SourceAnswerKeys);
        Assert.Equal(["A"], batches[2].Items[0].SourceAnswerKeys!);
    }

    [Fact]
    public void ApplyResults_SourceKeyAgrees_KeepsSourceKeyAndFillsEmptyExplanationAndCefr()
    {
        var q = MakeQuestion(correctKey: "B", rationale: "", cefr: null);
        var stored = new CatalogStoredProposal(MakeStandaloneProposal(
            "p1", 1, q, warnings: ["SOURCE_ANSWER_REVIEW_REQUIRED", "EXPLANATION_REVIEW_REQUIRED"]));
        var results = new Dictionary<string, CatalogCompletionItemResult>
        {
            ["p1#0"] = new("p1#0", ["B"], true, "Dùng hiện tại hoàn thành với since + mốc thời gian.", "A2", "Matches since rule.")
        };

        var updated = CatalogCompletionPlanner.ApplyResults(stored, results);

        var updatedQ = Assert.Single([updated.Proposal.Question!]);
        Assert.True(updatedQ.Options.Single(o => o.OptionKey == "B").IsCorrect);
        Assert.Equal("Dùng hiện tại hoàn thành với since + mốc thời gian.", updatedQ.Explanation.Rationale);
        Assert.Equal("A2", updatedQ.TargetCefr);
        Assert.Contains("SOURCE_ANSWER_REVIEW_REQUIRED", updated.Proposal.Warnings);
        Assert.Contains("AI_SUGGESTED_CEFR", updated.Proposal.Warnings);
        Assert.DoesNotContain("EXPLANATION_REVIEW_REQUIRED", updated.Proposal.Warnings);
        Assert.DoesNotContain("SOURCE_KEY_DISAGREES", updated.Proposal.Warnings);
        var note = Assert.Single(updated.Proposal.Completion!);
        Assert.Equal(["explanation", "cefr"], note.FilledFields);
        Assert.False(note.SourceKeyDisagrees);
    }

    [Fact]
    public void ApplyResults_SourceKeyDisagrees_KeepsSourceKeyAndAddsDisagreementWarning()
    {
        var q = MakeQuestion(correctKey: "B", rationale: "Source explanation.", cefr: "B1");
        var stored = new CatalogStoredProposal(MakeStandaloneProposal("p1", 1, q));
        var results = new Dictionary<string, CatalogCompletionItemResult>
        {
            ["p1#0"] = new("p1#0", ["C"], true, "Không ghi đè", "A1", "Động từ quá khứ phù hợp hơn theo ngữ cảnh.")
        };

        var updated = CatalogCompletionPlanner.ApplyResults(stored, results);

        var updatedQ = updated.Proposal.Question!;
        Assert.True(updatedQ.Options.Single(o => o.OptionKey == "B").IsCorrect);
        Assert.False(updatedQ.Options.Single(o => o.OptionKey == "C").IsCorrect);
        Assert.Equal("Source explanation.", updatedQ.Explanation.Rationale);
        Assert.Equal("B1", updatedQ.TargetCefr);
        Assert.Contains("SOURCE_KEY_DISAGREES", updated.Proposal.Warnings);
        var note = Assert.Single(updated.Proposal.Completion!);
        Assert.True(note.SourceKeyDisagrees);
        Assert.Equal(["C"], note.AiAnswerKeys!);
        Assert.Contains("quá khứ", note.Rationale);
    }

    [Fact]
    public void ApplyResults_NoSourceKey_ConfidentAndUncertain_FollowsRules()
    {
        var qConfident = MakeQuestion(correctKey: null, rationale: "", cefr: null);
        var storedConfident = new CatalogStoredProposal(MakeStandaloneProposal(
            "p1", 1, qConfident, warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"]));
        var qUncertain = MakeQuestion(correctKey: null, rationale: "", cefr: null);
        var storedUncertain = new CatalogStoredProposal(MakeStandaloneProposal(
            "p2", 1, qUncertain, warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"]));

        var results = new Dictionary<string, CatalogCompletionItemResult>
        {
            ["p1#0"] = new("p1#0", ["B"], true, "Because of since 2020.", "B1", "Clear present perfect."),
            ["p2#0"] = new("p2#0", [], false, "Should not fill without confidence", "A2", "Not enough context.")
        };

        var updated1 = CatalogCompletionPlanner.ApplyResults(storedConfident, results);
        Assert.True(updated1.Proposal.Question!.Options.Single(o => o.OptionKey == "B").IsCorrect);
        Assert.Equal("Because of since 2020.", updated1.Proposal.Question!.Explanation.Rationale);
        Assert.Equal("B1", updated1.Proposal.Question!.TargetCefr);
        Assert.Contains("AI_SUGGESTED_ANSWER", updated1.Proposal.Warnings);
        Assert.Contains("AI_SUGGESTED_CEFR", updated1.Proposal.Warnings);
        Assert.DoesNotContain("MISSING_SOURCE_ANSWER", updated1.Proposal.Warnings);

        var updated2 = CatalogCompletionPlanner.ApplyResults(storedUncertain, results);
        Assert.All(updated2.Proposal.Question!.Options, o => Assert.False(o.IsCorrect));
        Assert.Equal("", updated2.Proposal.Question!.Explanation.Rationale);
        Assert.Contains("MISSING_SOURCE_ANSWER", updated2.Proposal.Warnings);
    }

    [Fact]
    public void ApplyResults_ExistingExplanationAndInvalidCefrOrInvalidOptions_AreProtected()
    {
        var qExisting = MakeQuestion(correctKey: null, rationale: "Lời giải gốc không bị ghi đè", cefr: null);
        var storedExisting = new CatalogStoredProposal(MakeStandaloneProposal("p1", 1, qExisting, warnings: ["MISSING_SOURCE_ANSWER"]));

        var qBadKey = MakeQuestion(correctKey: null, rationale: "", cefr: null);
        var storedBadKey = new CatalogStoredProposal(MakeStandaloneProposal("p2", 1, qBadKey, warnings: ["MISSING_SOURCE_ANSWER"]));

        var qMultiOnSingle = MakeQuestion(correctKey: null, rationale: "", cefr: null, type: QuestionType.SingleChoice);
        var storedMultiOnSingle = new CatalogStoredProposal(MakeStandaloneProposal("p3", 1, qMultiOnSingle, warnings: ["MISSING_SOURCE_ANSWER"]));

        var results = new Dictionary<string, CatalogCompletionItemResult>
        {
            ["p1#0"] = new("p1#0", ["B"], true, "Giải thích mới bị bỏ qua", "C9", "Invalid CEFR ignored"),
            ["p2#0"] = new("p2#0", ["Z"], true, "Nonexistent option key", "B1", "Bad key"),
            ["p3#0"] = new("p3#0", ["A", "B"], true, "Two keys for single choice", "B1", "Bad count")
        };

        var updated1 = CatalogCompletionPlanner.ApplyResults(storedExisting, results);
        Assert.Equal("Lời giải gốc không bị ghi đè", updated1.Proposal.Question!.Explanation.Rationale);
        Assert.Null(updated1.Proposal.Question!.TargetCefr);
        Assert.DoesNotContain("AI_SUGGESTED_CEFR", updated1.Proposal.Warnings);

        var updated2 = CatalogCompletionPlanner.ApplyResults(storedBadKey, results);
        Assert.All(updated2.Proposal.Question!.Options, o => Assert.False(o.IsCorrect));
        Assert.Null(updated2.Proposal.Question!.TargetCefr);
        Assert.Contains("MISSING_SOURCE_ANSWER", updated2.Proposal.Warnings);

        var updated3 = CatalogCompletionPlanner.ApplyResults(storedMultiOnSingle, results);
        Assert.All(updated3.Proposal.Question!.Options, o => Assert.False(o.IsCorrect));
        Assert.Null(updated3.Proposal.Question!.TargetCefr);
        Assert.Contains("MISSING_SOURCE_ANSWER", updated3.Proposal.Warnings);
    }

    [Fact]
    public void CompleterPromptAndParser_SolveBeforeSourceKey_AndHandleMalformedFields()
    {
        var req = new CatalogCompletionRequest(
            1,
            [new(10, 1, "Page 1", "Source passage")],
            [
                new(
                    "p1#0",
                    "Grammar",
                    "SingleChoice",
                    "She ____ here.",
                    [new("A", "go", 0, false), new("B", "goes", 1, true)],
                    ["B"],
                    null,
                    new(false, true, true))
            ]);

        var prompt = GeminiCatalogQuestionCompleter.BuildPrompt(req);
        Assert.Contains("independentAnswerKeys FIRST", prompt, StringComparison.Ordinal);
        Assert.Contains("Vietnamese", prompt, StringComparison.Ordinal);
        Assert.DoesNotContain("\"isCorrect\"", prompt, StringComparison.OrdinalIgnoreCase);

        var itemPos = prompt.IndexOf("\"itemKey\":\"p1#0\"", StringComparison.Ordinal);
        var sourceKeyPos = prompt.IndexOf("\"sourceAnswerKeys\":[\"B\"]", StringComparison.Ordinal);
        Assert.True(itemPos >= 0 && sourceKeyPos > itemPos);

        var parsed = GeminiCatalogQuestionCompleter.ParseItems("""
            {"items":[
              {"itemKey":"p1#0","independentAnswerKeys":["B"],"confident":true,"explanationVi":"Chủ ngữ số ít","suggestedCefr":"A1","rationale":"OK"},
              {"itemKey":"p2#0","confident":false},
              {"unexpected":true}
            ]}
            """);

        Assert.NotNull(parsed);
        Assert.Equal(2, parsed!.Length);
        Assert.Equal(["B"], parsed[0].IndependentAnswerKeys);
        Assert.Empty(parsed[1].IndependentAnswerKeys);
        Assert.False(parsed[1].Confident);
        Assert.Equal("", parsed[1].ExplanationVi);
        Assert.Null(parsed[1].SuggestedCefr);

        Assert.Null(GeminiCatalogQuestionCompleter.ParseItems("{\"wrong\":[]}"));
    }

    [Fact]
    public async Task GeminiCatalogQuestionCompleter_CompleteAsync_SendsThinkingBudgetAndParsesResponse()
    {
        string? capturedBody = null;
        var handler = new RecordingHttpHandler(req =>
        {
            capturedBody = req.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(new
                {
                    candidates = new[]
                    {
                        new
                        {
                            finishReason = "STOP",
                            content = new
                            {
                                parts = new[]
                                {
                                    new
                                    {
                                        text = """{"items":[{"itemKey":"p1#0","independentAnswerKeys":["B"],"confident":true,"explanationVi":"Đáp án B đúng.","suggestedCefr":"B1","rationale":"Rõ ràng"}]}"""
                                    }
                                }
                            }
                        }
                    }
                }), Encoding.UTF8, "application/json")
            };
        });

        var client = new HttpClient(handler);
        var completer = new GeminiCatalogQuestionCompleter(
            client,
            Options.Create(new GeminiOptions
            {
                ApiKey = "test-key",
                Model = "gemini-2.5-flash",
                CompleteThinkingBudget = 4096
            }));

        var result = await completer.CompleteAsync(
            new(1, [], [new("p1#0", "Grammar", "SingleChoice", "Stem", [new("A", "x", 0, false), new("B", "y", 1, false)], null, null, new(true, true, true))]),
            default);

        Assert.Null(result.ErrorCode);
        Assert.Equal(GeminiCatalogQuestionCompleter.Version, result.PromptVersion);
        var item = Assert.Single(result.Items);
        Assert.Equal(["B"], item.IndependentAnswerKeys);
        Assert.Equal("Đáp án B đúng.", item.ExplanationVi);
        Assert.NotNull(capturedBody);
        Assert.Contains("\"thinkingBudget\":4096", capturedBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Reviewer_CritiquePrompt_AllowsVietnameseAndEnglishExplanations()
    {
        var requests = new List<string>();
        var call = 0;
        var handler = new RecordingHttpHandler(req =>
        {
            requests.Add(req.Content!.ReadAsStringAsync().GetAwaiter().GetResult());
            call++;
            var payloadText = call == 1
                ? """{"solutions":[{"questionId":1,"answerOptionKeys":["B"],"ambiguous":false,"evidenceQuote":null,"rationale":"Matches grammar","suggestedCefr":"A2"}]}"""
                : """{"checks":[{"questionId":1,"explanationSupported":true,"problem":"","classificationSupported":true,"classificationProblem":""}]}""";

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(new
                {
                    candidates = new[]
                    {
                        new { finishReason = "STOP", content = new { parts = new[] { new { text = payloadText } } } }
                    }
                }), Encoding.UTF8, "application/json")
            };
        });

        var reviewer = new GeminiCatalogReviewer(
            new HttpClient(handler),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" }));

        var result = await reviewer.ReviewAsync(
            [new(1, "She ____ here.", "Grammar", "A2", [new("A", "live"), new("B", "lives")], ["B"], "Chủ ngữ số ít dùng lives.", null)],
            default);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal(2, requests.Count);
        Assert.Contains("Vietnamese or English", requests[1], StringComparison.Ordinal);
    }

    [Fact]
    public async Task Run_ExtractQuestions_14Of40_NotPartialAndSingleCall_AndPreservesVerifiedExplanation()
    {
        var generated = Enumerable.Range(1, 14).Select(i => MakeStandaloneProposal(
            $"g{i}",
            10,
            MakeQuestion($"Question {i}. Choose item {i}", correctKey: "B", rationale: i == 1 ? "Verified source rationale" : "", cefr: null),
            quote: $"Question {i}. Choose item {i}",
            answerEvidenceQuote: "Answer: B")).ToArray();

        var calls = 0;
        var lastCountAsked = 0;
        var generator = new DelegateGenerator((req, _) =>
        {
            calls++;
            lastCountAsked = req.Count;
            return Task.FromResult(new CatalogGenerationResult("gemini-2.5-flash", "catalog-document-v8", generated, false));
        });

        var fixture = CreateHandlerFixture(settings: new CatalogDocumentSettings(
            "ExtractQuestions", [1], [], [], 40, "", true, "idem-14", AutoClassify: true),
            sourceText: string.Join("\n", Enumerable.Range(1, 14).Select(i => $"Question {i}. Choose item {i}\nA. lives\nB. has lived\nC. lived\nD. living\nAnswer: B" + (i == 1 ? "\nExplanation: Verified source rationale" : ""))),
            generator: generator);

        var job = await fixture.RunHandler.Handle(new RunCatalogDocumentJobCommand(BankType.Placement, 1), default);

        Assert.Equal(1, calls);
        Assert.Equal(40, lastCountAsked);
        Assert.Equal("Review", job.Status);
        Assert.False(job.Manifest.Partial);
        Assert.False(job.Manifest.LimitedByCount);
        Assert.Equal("Pending", job.Manifest.CompletionStatus);
        Assert.Equal(14, job.Manifest.Proposals.Count);
        Assert.Equal("Verified source rationale", job.Manifest.Proposals[0].Proposal.Question!.Explanation.Rationale);
        Assert.DoesNotContain("EXPLANATION_REVIEW_REQUIRED", job.Manifest.Proposals[0].Proposal.Warnings);
        Assert.Contains("EXPLANATION_REVIEW_REQUIRED", job.Manifest.Proposals[1].Proposal.Warnings);
    }

    [Fact]
    public async Task Run_ExtractQuestions_Over40Ceiling_SetsLimitedByCountAndPartial()
    {
        var generated = Enumerable.Range(1, 45).Select(i => MakeStandaloneProposal(
            $"g{i}",
            10,
            MakeQuestion($"Item {i} text", correctKey: null, rationale: "", cefr: null),
            quote: $"Item {i} text")).ToArray();

        var generator = new DelegateGenerator((_, _) =>
            Task.FromResult(new CatalogGenerationResult("gemini-2.5-flash", "catalog-document-v8", generated, false)));

        var fixture = CreateHandlerFixture(
            settings: new CatalogDocumentSettings("ExtractQuestions", [1], [], [], 40, "", true, "idem-45", AutoClassify: true),
            sourceText: string.Join("\n", Enumerable.Range(1, 45).Select(i => $"Item {i} text\nA. lives\nB. has lived\nC. lived\nD. living")),
            generator: generator);

        var job = await fixture.RunHandler.Handle(new RunCatalogDocumentJobCommand(BankType.Placement, 1), default);

        Assert.Equal("Review", job.Status);
        Assert.True(job.Manifest.Partial);
        Assert.True(job.Manifest.LimitedByCount);
        Assert.Equal(40, job.Manifest.Proposals.Count);
        Assert.Equal(5, job.Manifest.RejectionReasons!["COUNT_LIMIT"]);
    }

    [Fact]
    public async Task CompleteHandler_MultiDocAndBatchFailure_PreservesProposalsAndSupportsRetry()
    {
        var initialProposals = new[]
        {
            new CatalogStoredProposal(MakeStandaloneProposal("p1", 10, MakeQuestion("Doc1 Question 1", null, "", null), warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"])),
            new CatalogStoredProposal(MakeStandaloneProposal("p2", 20, MakeQuestion("Doc2 Question 1", null, "", null), warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"]))
        };
        var manifest = new CatalogDocumentManifest(
            "gemini-2.5-flash", "catalog-document-v8", false, initialProposals,
            ProcessedSegments: 2, TotalSegments: 2, CompletedBatches: 1, AiCalls: 1,
            CompletionStatus: "Pending");

        var failDoc2 = true;
        var requestedDocIds = new List<long>();
        var completer = new DelegateCompleter((req, _) =>
        {
            requestedDocIds.Add(req.DocumentId);
            if (req.DocumentId == 2 && failDoc2)
                return Task.FromResult(new CatalogCompletionResult("gemini-2.5-flash", "catalog-complete-v1", [], "CATALOG_AI_UNAVAILABLE"));

            return Task.FromResult(new CatalogCompletionResult(
                "gemini-2.5-flash",
                "catalog-complete-v1",
                req.Items.Select(i => new CatalogCompletionItemResult(i.ItemKey, ["B"], true, "Giải thích tiếng Việt.", "B1", "OK")).ToArray()));
        });

        var fixture = CreateMultiDocHandlerFixture(manifest, completer);

        // First call: Doc 1 completes, Doc 2 fails -> proposals preserved, CompletionStatus=Failed
        var firstResult = await fixture.CompleteHandler.Handle(new CompleteCatalogDocumentJobCommand(BankType.Placement, 1), default);
        Assert.Equal("Review", firstResult.Status);
        Assert.Equal("Failed", firstResult.Manifest.CompletionStatus);
        Assert.Equal("CATALOG_AI_UNAVAILABLE", firstResult.ErrorCode);
        Assert.Equal(2, firstResult.Manifest.Proposals.Count);
        Assert.True(firstResult.Manifest.Proposals[0].Proposal.Question!.Options.Single(o => o.OptionKey == "B").IsCorrect);
        Assert.Contains("AI_SUGGESTED_ANSWER", firstResult.Manifest.Proposals[0].Proposal.Warnings);
        Assert.Contains("COMPLETION_FAILED", firstResult.Manifest.Proposals[1].Proposal.Warnings);
        Assert.Equal([1, 2], requestedDocIds);

        // Second call (retry): only Doc 2 still needs completion!
        requestedDocIds.Clear();
        failDoc2 = false;
        var secondResult = await fixture.CompleteHandler.Handle(new CompleteCatalogDocumentJobCommand(BankType.Placement, 1), default);

        Assert.Equal("Review", secondResult.Status);
        Assert.Equal("Done", secondResult.Manifest.CompletionStatus);
        Assert.Null(secondResult.ErrorCode);
        Assert.Equal([2], requestedDocIds);
        Assert.DoesNotContain("COMPLETION_FAILED", secondResult.Manifest.Proposals[1].Proposal.Warnings);
        Assert.Contains("AI_SUGGESTED_ANSWER", secondResult.Manifest.Proposals[1].Proposal.Warnings);
        Assert.Equal("Giải thích tiếng Việt.", secondResult.Manifest.Proposals[1].Proposal.Question!.Explanation.Rationale);
    }

    [Fact]
    public async Task GeminiCatalogQuestionGenerator_V9_RequiresVietnameseRationaleAndCefrInGenerateAndFullExtract()
    {
        var requests = new List<string>();
        var handler = new RecordingHttpHandler(req =>
        {
            requests.Add(req.Content!.ReadAsStringAsync().GetAwaiter().GetResult());

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""
                    {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\"proposals\":[],\"partial\":false}"}]}}]}
                    """, Encoding.UTF8, "application/json")
            };
        });

        var generator = new GeminiCatalogQuestionGenerator(
            new HttpClient(handler),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" }));
        var lookups = new CatalogLookupDto([new(1, "Grammar", "Grammar", "SingleQuestion")]);
        var sources = new[] { new CatalogGenerationSource(1, 10, "Page 1", "Sample text") };

        var genResult = await generator.GenerateAsync(
            new("GenerateQuestions", ["Grammar"], ["B1"], 5, "", lookups, sources, AutoClassify: true), default);
        var extResult = await generator.GenerateAsync(
            new("ExtractQuestions", ["Grammar"], ["B1"], 40, "", lookups, sources, AutoClassify: true), default);

        Assert.Equal("catalog-document-v11", genResult.PromptVersion);
        Assert.Equal("catalog-document-v11", extResult.PromptVersion);
        Assert.Equal(2, requests.Count);
        Assert.Contains("clear, concise Vietnamese", requests[0], StringComparison.Ordinal);
        Assert.Contains("always choose a valid targetCefr", requests[0], StringComparison.Ordinal);
        Assert.Contains("extract every existing question in SOURCE_DATA up to REQUEST.count", requests[1], StringComparison.Ordinal);
        Assert.Contains("without its leading label", requests[1], StringComparison.Ordinal);
    }

    [Fact]
    public void LegacyManifestJson_WithoutCompletionStatusOrLimitedByCount_DeserializesWithSafeDefaults()
    {
        const string legacyJson = """
            {"model":"gemini-2.5-flash","promptVersion":"catalog-document-v7","partial":false,"proposals":[],"processedSegments":1,"totalSegments":1,"completedBatches":1,"aiCalls":1,"generatedProposals":0,"rejectedProposals":0}
            """;

        var manifest = CatalogDocumentJobs.ReadManifest(legacyJson);

        Assert.False(manifest.LimitedByCount);
        Assert.Equal("NotNeeded", manifest.CompletionStatus);
    }

    [Fact]
    public async Task Run_ExtractQuestions_RationaleNotFoundInSource_IsDroppedAndFlaggedForReview()
    {
        var generated = new[]
        {
            MakeStandaloneProposal("g1", 10,
                MakeQuestion("Question 1. Choose word one", correctKey: "B", rationale: "Because the model decided so."),
                quote: "Question 1. Choose word one", answerEvidenceQuote: "Answer: B"),
            MakeStandaloneProposal("g2", 10,
                MakeQuestion("Question 2. Choose word two", correctKey: "B", rationale: "Present perfect with since."),
                quote: "Question 2. Choose word two", answerEvidenceQuote: "Answer: B")
        };
        var generator = new DelegateGenerator((_, _) =>
            Task.FromResult(new CatalogGenerationResult("gemini-2.5-flash", "catalog-document-v8", generated, false)));
        var fixture = CreateHandlerFixture(
            new CatalogDocumentSettings("ExtractQuestions", [1], [], [], 40, "", true, "idem-rationale", AutoClassify: true),
            "Question 1. Choose word one\nA. lives\nB. has lived\nC. lived\nD. living\nAnswer: B\n" +
            "Question 2. Choose word two\nA. lives\nB. has lived\nC. lived\nD. living\nAnswer: B\nExplanation: Present perfect with since.",
            generator);

        var job = await fixture.RunHandler.Handle(new RunCatalogDocumentJobCommand(BankType.Placement, 1), default);

        var invented = job.Manifest.Proposals[0].Proposal;
        Assert.Equal("", invented.Question!.Explanation.Rationale);
        Assert.Contains("EXPLANATION_REVIEW_REQUIRED", invented.Warnings);
        var copied = job.Manifest.Proposals[1].Proposal;
        Assert.Equal("Present perfect with since.", copied.Question!.Explanation.Rationale);
        Assert.DoesNotContain("EXPLANATION_REVIEW_REQUIRED", copied.Warnings);
    }

    [Fact]
    public void ApplyResults_CefrOutsideSelectedLevels_IsNotFilled_ButSelectedLevelIs()
    {
        var stored = new CatalogStoredProposal(MakeStandaloneProposal(
            "p1", 1, MakeQuestion(correctKey: "B", rationale: "Có lời giải", cefr: null)));
        var results = new Dictionary<string, CatalogCompletionItemResult>
        {
            ["p1#0"] = new("p1#0", ["B"], true, "", "C1", "ok")
        };
        IReadOnlySet<string> selected = new HashSet<string> { "A2", "B1" };

        var outside = CatalogCompletionPlanner.ApplyResults(stored, results, allowedLevels: selected);
        Assert.Null(outside.Proposal.Question!.TargetCefr);
        Assert.DoesNotContain("AI_SUGGESTED_CEFR", outside.Proposal.Warnings);

        results["p1#0"] = new("p1#0", ["B"], true, "", "B1", "ok");
        var inside = CatalogCompletionPlanner.ApplyResults(stored, results, allowedLevels: selected);
        Assert.Equal("B1", inside.Proposal.Question!.TargetCefr);
        Assert.Contains("AI_SUGGESTED_CEFR", inside.Proposal.Warnings);

        var free = CatalogCompletionPlanner.ApplyResults(stored, new Dictionary<string, CatalogCompletionItemResult>
        {
            ["p1#0"] = new("p1#0", ["B"], true, "", "C1", "ok")
        });
        Assert.Equal("C1", free.Proposal.Question!.TargetCefr);
    }

    [Fact]
    public async Task CompleteHandler_WithoutAutoClassify_HonoursTheSelectedLevels()
    {
        var manifest = new CatalogDocumentManifest(
            "gemini-2.5-flash", "catalog-document-v8", false,
            [new CatalogStoredProposal(MakeStandaloneProposal("p1", 10, MakeQuestion(correctKey: "B", rationale: "Có lời giải", cefr: null))),
             new CatalogStoredProposal(MakeStandaloneProposal("p2", 10, MakeQuestion("Other ____ here.", correctKey: "B", rationale: "Có lời giải", cefr: null), quote: "Other ____ here."))],
            ProcessedSegments: 1, TotalSegments: 1, CompletedBatches: 1, AiCalls: 1, CompletionStatus: "Pending");
        var completer = new DelegateCompleter((req, _) => Task.FromResult(new CatalogCompletionResult(
            "gemini-2.5-flash", "catalog-complete-v1",
            req.Items.Select(i => new CatalogCompletionItemResult(i.ItemKey, ["B"], true, "", i.ItemKey == "p1#0" ? "C1" : "B1", "ok")).ToArray())));
        var fixture = CreateHandlerFixture(
            new CatalogDocumentSettings("ExtractQuestions", [1], ["Grammar"], ["A2", "B1"], 40, "", true, "idem-levels", AutoClassify: false),
            "She ____ here since 2020.\nOther ____ here.", completer: completer);
        fixture.Job.Status = "Review";
        fixture.Job.ResultManifestJson = CatalogDocumentJobs.Write(manifest);

        var job = await fixture.CompleteHandler.Handle(new CompleteCatalogDocumentJobCommand(BankType.Placement, 1), default);

        Assert.Equal("Done", job.Manifest.CompletionStatus);
        Assert.Null(job.Manifest.Proposals[0].Proposal.Question!.TargetCefr);
        Assert.Equal("B1", job.Manifest.Proposals[1].Proposal.Question!.TargetCefr);
    }

    [Theory]
    [InlineData("A", "A/ involved", "involved")]
    [InlineData("B", "(B) evolved", "evolved")]
    [InlineData("C", "C. concerned", "concerned")]
    [InlineData("D", "D: transferred", "transferred")]
    [InlineData("A", "A) text with spaces", "text with spaces")]
    [InlineData("a", "A/ keys differ only by case", "keys differ only by case")]
    [InlineData("A", "B/ the label is another option's", "B/ the label is another option's")]
    [InlineData("A", "A/", "A/")]
    [InlineData("A", "A.Smith", "A.Smith")]
    [InlineData("A", "Apples are red", "Apples are red")]
    [InlineData("AB", "A/ two-letter keys are left alone", "A/ two-letter keys are left alone")]
    public void StripOptionLabels_RemovesOnlyALabelThatRepeatsTheOptionKey(string key, string content, string expected)
    {
        var question = MakeQuestion() with { Options = [new(key, content, 0, false), new("Z", "other", 1, false)] };
        var stripped = RunCatalogDocumentJobHandler.StripOptionLabels(MakeStandaloneProposal("p1", 10, question));

        Assert.Equal(expected, stripped.Question!.Options[0].Content);
        Assert.Equal("other", stripped.Question.Options[1].Content);
        Assert.Equal(key, stripped.Question.Options[0].OptionKey);
    }

    [Theory]
    [InlineData("8.What do you usually do ____ the weekend?", "What do you usually do ____ the weekend?")]
    [InlineData("Question 31. What unexpected benefit did they gain?", "What unexpected benefit did they gain?")]
    [InlineData("12) Which word fits?", "Which word fits?")]
    [InlineData("3.14 is the value of pi. True or false?", "3.14 is the value of pi. True or false?")]
    [InlineData("1:30 is half past one. Which word fits?", "1:30 is half past one. Which word fits?")]
    [InlineData("10 apples are on the table. How many?", "10 apples are on the table. How many?")]
    [InlineData("What do you usually do ____ the weekend?", "What do you usually do ____ the weekend?")]
    [InlineData("7.", "7.")]
    public void StripOptionLabels_RemovesALeadingQuestionNumberFromThePrompt(string prompt, string expected)
    {
        var question = MakeQuestion() with { Prompt = prompt };
        var stripped = RunCatalogDocumentJobHandler.StripOptionLabels(MakeStandaloneProposal("p1", 10, question));

        Assert.Equal(expected, stripped.Question!.Prompt);
    }

    [Fact]
    public void StripOptionLabels_HandlesQuestionSetsAndMissingParts()
    {
        var set = new CatalogSetInput
        {
            SkillCode = "Reading",
            Title = "Passage",
            Stimulus = new CatalogStimulusInput("Reading", "", "text", null, null, null, 0),
            Questions = [MakeQuestion() with { Options = [new("A", "A/ lives", 0, false), new("B", "B/ lived", 1, false)] }]
        };
        var proposal = new CatalogGeneratedProposal("s1", "questionSet", null, set, [new(10, "q")], []);

        var stripped = RunCatalogDocumentJobHandler.StripOptionLabels(proposal);

        Assert.Equal(["lives", "lived"], stripped.Set!.Questions[0].Options.Select(o => o.Content));
        Assert.Null(RunCatalogDocumentJobHandler.StripOptionLabels(null!));
        var noQuestion = new CatalogGeneratedProposal("e1", "question", null, null, [], []);
        Assert.Null(RunCatalogDocumentJobHandler.StripOptionLabels(noQuestion).Question);
    }

    [Fact]
    public async Task Run_ExtractQuestions_OptionLabelsFromTheSourceAreStrippedAndStillMatchTheSource()
    {
        var labelled = MakeQuestion("Question 1. Choose one", correctKey: "B") with
        {
            Options = [new("A", "A/ lives", 0, false), new("B", "B/ has lived", 1, true), new("C", "C/ lived", 2, false), new("D", "D/ living", 3, false)]
        };
        var generator = new DelegateGenerator((_, _) => Task.FromResult(new CatalogGenerationResult(
            "gemini-2.5-flash", "catalog-document-v11",
            [MakeStandaloneProposal("g1", 10, labelled, quote: "Question 1. Choose one", answerEvidenceQuote: "Answer: B")], false)));
        var fixture = CreateHandlerFixture(
            new CatalogDocumentSettings("ExtractQuestions", [1], [], [], 40, "", true, "idem-labels", AutoClassify: true),
            "Question 1. Choose one\nA/ lives\nB/ has lived\nC/ lived\nD/ living\nAnswer: B",
            generator);

        var job = await fixture.RunHandler.Handle(new RunCatalogDocumentJobCommand(BankType.Placement, 1), default);

        var options = Assert.Single(job.Manifest.Proposals).Proposal.Question!.Options;
        Assert.Equal(["lives", "has lived", "lived", "living"], options.Select(o => o.Content));
        Assert.Equal(["A", "B", "C", "D"], options.Select(o => o.OptionKey));
        Assert.True(options.Single(o => o.OptionKey == "B").IsCorrect);
        Assert.Equal(0, job.Manifest.RejectionReasons?.GetValueOrDefault("NOT_VERBATIM") ?? 0);
    }

    [Fact]
    public void CompactReferences_DropsExactRepeats_AndKeepsAtMostThreeQuotesPerSegment()
    {
        CatalogGeneratedReference[] references =
        [
            new(10, "The passage begins here."),
            new(10, "  the PASSAGE   begins here! "), // the same words with other spacing, case and punctuation
            new(10, "A second quote."),
            new(10, "A third quote."),
            new(10, "A fourth quote."),
            new(10, "A fifth quote."),
            new(20, "Quote in another segment."),
            new(20, "Quote in another segment.")
        ];

        var kept = RunCatalogDocumentJobHandler.CompactReferences(references);

        Assert.Equal(
            [(10L, "The passage begins here."), (10L, "A second quote."), (10L, "A third quote."), (20L, "Quote in another segment.")],
            kept.Select(r => (r.SegmentId, r.Quote)));
    }

    [Fact]
    public void CompactReferences_LeavesMalformedReferencesForValidationToReject()
    {
        IReadOnlyList<CatalogGeneratedReference> withNull = new CatalogGeneratedReference[] { new(1, "quote"), null! };

        Assert.Same(withNull, RunCatalogDocumentJobHandler.CompactReferences(withNull));
        Assert.Null(RunCatalogDocumentJobHandler.CompactReferences(null));
    }

    [Fact]
    public async Task Run_ReadingSetCitedOncePerQuestion_StoresACompactSetOfReferences()
    {
        const string passage = "Noise is part of modern life. Loud sound can damage hearing. Doctors advise ear protection. Quiet helps children learn.";
        var references = new CatalogGeneratedReference[]
        {
            new(10, "Noise is part of modern life."), new(10, "Loud sound can damage hearing."), new(10, "Doctors advise ear protection."),
            new(10, "Quiet helps children learn."), new(10, "Noise is part of modern life."), new(10, "Loud sound can damage hearing.")
        };
        var set = new CatalogSetInput
        {
            SkillCode = "Reading",
            SkillAreaId = 3,
            Title = "Noise",
            Stimulus = new CatalogStimulusInput("Reading", "", passage, null, null, null, 0),
            Questions =
            [
                MakeQuestion("Question 1. Choose one", correctKey: "B", skill: "Reading"),
                MakeQuestion("Question 2. Choose one", correctKey: "B", skill: "Reading")
            ]
        };
        var proposal = new CatalogGeneratedProposal("g1", "questionSet", null, set, references, [], "Answer: B");
        var generator = new DelegateGenerator((_, _) =>
            Task.FromResult(new CatalogGenerationResult("gemini-2.5-flash", "catalog-document-v11", [proposal], false)));
        var fixture = CreateHandlerFixture(
            new CatalogDocumentSettings("ExtractQuestions", [1], [], [], 40, "", true, "idem-refs", AutoClassify: true),
            passage + "\nQuestion 1. Choose one\nA. lives\nB. has lived\nC. lived\nD. living\nAnswer: B\n" +
            "Question 2. Choose one\nA. lives\nB. has lived\nC. lived\nD. living\nAnswer: B",
            generator);

        var job = await fixture.RunHandler.Handle(new RunCatalogDocumentJobCommand(BankType.Placement, 1), default);

        var stored = Assert.Single(job.Manifest.Proposals).Proposal;
        Assert.Equal(RunCatalogDocumentJobHandler.MaxQuotesPerSegment, stored.References.Count);
        Assert.Equal(stored.References.Count, stored.References.Select(r => r.Quote).Distinct().Count());
        Assert.All(stored.References, r => Assert.Equal(10, r.SegmentId));
    }

    [Fact]
    public async Task CompleteHandler_BatchesOfDifferentDocuments_RunAtTheSameTime()
    {
        var initialProposals = new[]
        {
            new CatalogStoredProposal(MakeStandaloneProposal("p1", 10, MakeQuestion("Doc1 Question 1", null, "", null), warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"])),
            new CatalogStoredProposal(MakeStandaloneProposal("p2", 20, MakeQuestion("Doc2 Question 1", null, "", null), warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"]))
        };
        var manifest = new CatalogDocumentManifest(
            "gemini-2.5-flash", "catalog-document-v11", false, initialProposals,
            ProcessedSegments: 2, TotalSegments: 2, CompletedBatches: 1, AiCalls: 1, CompletionStatus: "Pending");
        var active = 0;
        var maxActive = 0;
        var completer = new DelegateCompleter(async (req, ct) =>
        {
            var now = Interlocked.Increment(ref active);
            lock (initialProposals) maxActive = Math.Max(maxActive, now);
            try
            {
                await Task.Delay(250, ct);
                return new CatalogCompletionResult("gemini-2.5-flash", "catalog-complete-v1",
                    req.Items.Select(i => new CatalogCompletionItemResult(i.ItemKey, ["B"], true, "Giải thích.", "B1", "OK")).ToArray());
            }
            finally { Interlocked.Decrement(ref active); }
        });
        var fixture = CreateMultiDocHandlerFixture(manifest, completer);

        var job = await fixture.CompleteHandler.Handle(new CompleteCatalogDocumentJobCommand(BankType.Placement, 1), default);

        Assert.Equal("Done", job.Manifest.CompletionStatus);
        Assert.Equal(2, maxActive);
        Assert.All(job.Manifest.Proposals, p => Assert.True(p.Proposal.Question!.Options.Single(o => o.OptionKey == "B").IsCorrect));
        Assert.Equal(3, job.Manifest.AiCalls); // the earlier call plus one per batch
    }

    [Fact]
    public async Task CompleteHandler_ABatchThatFailsWhileAnotherSucceeds_KeepsTheSuccessAndMarksOnlyTheFailure()
    {
        var initialProposals = new[]
        {
            new CatalogStoredProposal(MakeStandaloneProposal("p1", 10, MakeQuestion("Doc1 Question 1", null, "", null), warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"])),
            new CatalogStoredProposal(MakeStandaloneProposal("p2", 20, MakeQuestion("Doc2 Question 1", null, "", null), warnings: ["MISSING_SOURCE_ANSWER", "EXPLANATION_REVIEW_REQUIRED"]))
        };
        var manifest = new CatalogDocumentManifest(
            "gemini-2.5-flash", "catalog-document-v11", false, initialProposals,
            ProcessedSegments: 2, TotalSegments: 2, CompletedBatches: 1, AiCalls: 1, CompletionStatus: "Pending");
        var completer = new DelegateCompleter(async (req, _) =>
        {
            await Task.Delay(req.DocumentId == 2 ? 10 : 120);
            return req.DocumentId == 2
                ? new CatalogCompletionResult("gemini-2.5-flash", "catalog-complete-v1", [], "CATALOG_AI_UNAVAILABLE")
                : new CatalogCompletionResult("gemini-2.5-flash", "catalog-complete-v1",
                    req.Items.Select(i => new CatalogCompletionItemResult(i.ItemKey, ["B"], true, "Giải thích.", "B1", "OK")).ToArray());
        });
        var fixture = CreateMultiDocHandlerFixture(manifest, completer);

        var job = await fixture.CompleteHandler.Handle(new CompleteCatalogDocumentJobCommand(BankType.Placement, 1), default);

        Assert.Equal("Failed", job.Manifest.CompletionStatus);
        Assert.Equal("CATALOG_AI_UNAVAILABLE", job.ErrorCode);
        Assert.True(job.Manifest.Proposals[0].Proposal.Question!.Options.Single(o => o.OptionKey == "B").IsCorrect);
        Assert.DoesNotContain("COMPLETION_FAILED", job.Manifest.Proposals[0].Proposal.Warnings);
        Assert.Contains("COMPLETION_FAILED", job.Manifest.Proposals[1].Proposal.Warnings);
    }

    private sealed class RecordingHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(respond(request));
    }

    private sealed class DelegateGenerator(Func<CatalogGenerationRequest, CancellationToken, Task<CatalogGenerationResult>> fn) : ICatalogQuestionGenerator
    {
        public Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest request, CancellationToken ct) => fn(request, ct);
    }

    private sealed class DelegateCompleter(Func<CatalogCompletionRequest, CancellationToken, Task<CatalogCompletionResult>> fn) : ICatalogQuestionCompleter
    {
        public Task<CatalogCompletionResult> CompleteAsync(CatalogCompletionRequest request, CancellationToken ct) => fn(request, ct);
    }

    private static (RunCatalogDocumentJobHandler RunHandler, CompleteCatalogDocumentJobHandler CompleteHandler, ContentJob Job)
        CreateHandlerFixture(
            CatalogDocumentSettings settings,
            string sourceText,
            ICatalogQuestionGenerator? generator = null,
            ICatalogQuestionCompleter? completer = null)
    {
        var docs = new[]
        {
            new SourceDocumentVersion { Id = 1, BankId = 1, Citation = "Worksheet.docx", ExtractionStatus = "Succeeded", ByteSize = 512 }
        };
        var segs = new[]
        {
            new SourceSegment { Id = 10, DocumentVersionId = 1, PageNumber = 1, ExtractedText = sourceText, LocatorJson = """{"location":"Page 1"}""" }
        };
        var job = new ContentJob
        {
            Id = 1,
            BankId = 1,
            Kind = "CatalogDocument",
            Status = "Queued",
            ParametersJson = CatalogDocumentJobs.Write(settings),
            ResultManifestJson = "{}"
        };
        var jobSources = new[] { new ContentJobSource { ContentJobId = 1, DocumentVersionId = 1, DisplayOrder = 0 } };
        return BuildHandlers(job, docs, segs, jobSources, generator, completer);
    }

    private static (RunCatalogDocumentJobHandler RunHandler, CompleteCatalogDocumentJobHandler CompleteHandler, ContentJob Job)
        CreateMultiDocHandlerFixture(CatalogDocumentManifest manifest, ICatalogQuestionCompleter completer)
    {
        var docs = new[]
        {
            new SourceDocumentVersion { Id = 1, BankId = 1, Citation = "Doc1.docx", ExtractionStatus = "Succeeded", ByteSize = 200 },
            new SourceDocumentVersion { Id = 2, BankId = 1, Citation = "Doc2.docx", ExtractionStatus = "Succeeded", ByteSize = 200 }
        };
        var segs = new[]
        {
            new SourceSegment { Id = 10, DocumentVersionId = 1, PageNumber = 1, ExtractedText = "Doc1 Question 1", LocatorJson = """{"location":"Page 1"}""" },
            new SourceSegment { Id = 20, DocumentVersionId = 2, PageNumber = 1, ExtractedText = "Doc2 Question 1", LocatorJson = """{"location":"Page 1"}""" }
        };
        var job = new ContentJob
        {
            Id = 1,
            BankId = 1,
            Kind = "CatalogDocument",
            Status = "Review",
            ParametersJson = CatalogDocumentJobs.Write(new CatalogDocumentSettings("ExtractQuestions", [1, 2], [], [], 40, "", true, "multi-doc", AutoClassify: true)),
            ResultManifestJson = CatalogDocumentJobs.Write(manifest)
        };
        var jobSources = new[]
        {
            new ContentJobSource { ContentJobId = 1, DocumentVersionId = 1, DisplayOrder = 0 },
            new ContentJobSource { ContentJobId = 1, DocumentVersionId = 2, DisplayOrder = 1 }
        };
        return BuildHandlers(job, docs, segs, jobSources, completer: completer);
    }

    private static (RunCatalogDocumentJobHandler RunHandler, CompleteCatalogDocumentJobHandler CompleteHandler, ContentJob Job)
        BuildHandlers(
            ContentJob job,
            SourceDocumentVersion[] docs,
            SourceSegment[] segs,
            ContentJobSource[] jobSources,
            ICatalogQuestionGenerator? generator = null,
            ICatalogQuestionCompleter? completer = null)
    {
        var db = new Mock<IApplicationDbContext>();
        var user = new Mock<ICurrentUserService>();
        user.Setup(x => x.IsAuthenticated).Returns(true);
        user.Setup(x => x.UserId).Returns("1");

        db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((Func<CancellationToken, Task> op, CancellationToken token) => op(token));
        db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var bank = new QuestionBank { Id = 1, Type = BankType.Placement, Name = "Placement" };
        db.Setup(x => x.Users).Returns(new[] { new User { Id = 1, Role = UserRole.Coordinator, Status = UserStatus.Active, FullName = "Coordinator" } }.BuildMockDbSet().Object);
        db.Setup(x => x.CatalogBanks).Returns(new[] { new CatalogBank { BankId = 1, ManagementScope = CatalogWorkflowPolicy.SharedScope, Status = "Active", Bank = bank } }.BuildMockDbSet().Object);
        db.Setup(x => x.SkillAreas).Returns(new[] { new SkillArea { Id = 1, Name = "Grammar" }, new SkillArea { Id = 2, Name = "Vocabulary" }, new SkillArea { Id = 3, Name = "Reading" }, new SkillArea { Id = 4, Name = "Listening" } }.BuildMockDbSet().Object);
        db.Setup(x => x.ContentJobs).Returns(new[] { job }.BuildMockDbSet().Object);
        db.Setup(x => x.ContentJobSources).Returns(jobSources.BuildMockDbSet().Object);
        db.Setup(x => x.SourceDocumentVersions).Returns(docs.BuildMockDbSet().Object);
        db.Setup(x => x.SourceSegments).Returns(segs.BuildMockDbSet().Object);
        db.Setup(x => x.QuestionContentVersions).Returns(Array.Empty<QuestionContentVersion>().BuildMockDbSet().Object);
        db.Setup(x => x.QuestionDetailLabels).Returns(Array.Empty<QuestionDetailLabel>().BuildMockDbSet().Object);

        return (
            new RunCatalogDocumentJobHandler(db.Object, user.Object, generator ?? new DelegateGenerator((_, _) => Task.FromResult(new CatalogGenerationResult("", "", [], false)))),
            new CompleteCatalogDocumentJobHandler(db.Object, user.Object, completer ?? new DelegateCompleter((_, _) => Task.FromResult(new CatalogCompletionResult("", "", [])))),
            job);
    }
}
