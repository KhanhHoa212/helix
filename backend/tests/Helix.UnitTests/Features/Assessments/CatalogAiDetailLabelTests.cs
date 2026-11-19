using System.Net;
using System.Text;
using System.Text.Json;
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

public sealed class CatalogAiDetailLabelTests
{
    [Fact]
    public async Task GeminiCatalogQuestionGenerator_PromptIncludesExistingLabelsAndDetailLabel_WithoutTaxonomy()
    {
        var payload = """
        {
          "proposals": [
            {
              "id": "p1",
              "entryKind": "question",
              "question": {
                "skillCode": "Grammar",
                "skillAreaId": 6,
                "type": "SingleChoice",
                "prompt": "She ____ to Da Nang last week.",
                "maxPoints": 1,
                "targetCefr": "A2",
                "detailLabel": "Reported speech",
                "options": [
                  { "optionKey": "A", "content": "went", "displayOrder": 0, "isCorrect": true },
                  { "optionKey": "B", "content": "goes", "displayOrder": 1, "isCorrect": false }
                ],
                "explanation": { "rationale": "Last week triggers past simple." }
              },
              "set": null,
              "references": [ { "segmentId": 1, "quote": "She went to Da Nang last week." } ],
              "warnings": [],
              "answerEvidenceQuote": null
            }
          ],
          "partial": false
        }
        """;
        var http = new CapturingHttpHandler(payload);
        var generator = new GeminiCatalogQuestionGenerator(
            new HttpClient(http),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only", Model = "gemini-test" }));

        var existingLabels = new Dictionary<string, IReadOnlyList<string>>
        {
            ["Grammar"] = ["Past simple", "Modal verbs"]
        };
        var request = new CatalogGenerationRequest(
            "GenerateQuestions",
            ["Grammar"],
            ["A2"],
            1,
            "Focus on past tense.",
            new CatalogLookupDto(
                [new(6, "Grammar", "Grammar", "SingleQuestion")]),
            [new(1, 10, "Lesson 1", "She went to Da Nang last week.")],
            AutoClassify: true,
            AlreadyProposed: null,
            ExistingLabels: existingLabels);

        var result = await generator.GenerateAsync(request, default);

        Assert.Null(result.ErrorCode);
        Assert.Equal("catalog-document-v11", result.PromptVersion);
        var proposal = Assert.Single(result.Proposals);
        Assert.Equal("Reported speech", proposal.Question?.DetailLabel);

        var body = Assert.Single(http.Requests);
        Assert.Contains("EXISTING_LABELS", body, StringComparison.Ordinal);
        Assert.Contains("Past simple", body, StringComparison.Ordinal);
        Assert.Contains("Modal verbs", body, StringComparison.Ordinal);
        Assert.Contains("detailLabel", body, StringComparison.Ordinal);
        Assert.DoesNotContain("primaryObjectiveId", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("topicIds", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("learningObjectives", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("contentTopics", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task GeminiCatalogReviewer_ReviewAsync_UsesCurrentSkillOnlyPrompt_AndOmitsObjectiveChecks()
    {
        var http = new CapturingHttpHandler(
            """{"solutions":[{"questionId":1,"answerOptionKeys":["A"],"ambiguous":false,"rationale":"Yesterday takes past simple.","suggestedCefr":"A2"}]}""",
            """{"checks":[{"questionId":1,"explanationSupported":true,"problem":"","classificationSupported":true,"classificationProblem":""}]}""");
        var reviewer = new GeminiCatalogReviewer(
            new HttpClient(http),
            Options.Create(new GeminiOptions { ApiKey = "synthetic-test-only", Model = "gemini-test" }));

        var result = await reviewer.ReviewAsync(
            [new(1, "Yesterday I ____ home early.", "Grammar", "A2", [new("A", "went"), new("B", "go")], ["A"], "Past time marker.", null)]);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal(CatalogAiReviewVersion.Current, result.PromptVersion);
        Assert.Empty(result.Findings);
        Assert.Equal(2, http.Requests.Count);
        Assert.All(http.Requests, body =>
        {
            Assert.DoesNotContain("objective", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("topic", body, StringComparison.OrdinalIgnoreCase);
        });
        Assert.Contains("Grammar", http.Requests[1], StringComparison.Ordinal);
    }

    [Fact]
    public async Task RunCatalogDocumentJobHandler_LoadsTop50LabelsPerSkill_CanonicalizesAndTruncatesWithoutTaxonomyWarnings()
    {
        var fx = new AiJobFixture();
        var now = DateTimeOffset.UtcNow;

        // Seed 55 distinct Grammar labels across active versions; Label 01..50 have 2 uses, 51..55 have 1 use.
        long qId = 100;
        for (var i = 1; i <= 55; i++)
        {
            var uses = i <= 50 ? 2 : 1;
            var labelText = i == 1 ? "Past-simple" : $"Grammar Label {i:D2}";
            for (var u = 0; u < uses; u++)
            {
                qId++;
                fx.AddQuestionLabel(qId, skillId: 6, label: labelText, updatedAt: now.AddMinutes(-i));
            }
        }
        // Soft-deleted version only -> must not count toward existing labels.
        fx.AddQuestionLabel(++qId, skillId: 6, label: "Deleted Label Only", updatedAt: now, deletedAt: now);

        CatalogGenerationRequest? captured = null;
        fx.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .Callback<CatalogGenerationRequest, CancellationToken>((req, _) => captured = req)
            .ReturnsAsync(new CatalogGenerationResult(
                "gemini-test",
                "catalog-document-v6",
                [
                    AiJobFixture.QuestionProposal("p1", "PAST SIMPLE", "She went home.", "She went home."),
                    AiJobFixture.QuestionProposal("p2", "Complex relative clauses with prepositions in formal English", "The house in which he lived collapsed.", "he lived"),
                    AiJobFixture.QuestionProposal("p3", "   ", "They arrived at noon.", "arrived at noon.")
                ],
                false));

        var result = await fx.RunAsync();

        Assert.NotNull(captured);
        Assert.NotNull(captured!.ExistingLabels);
        Assert.True(captured.ExistingLabels!.TryGetValue("Grammar", out var sentLabels));
        Assert.Equal(50, sentLabels!.Count);
        Assert.DoesNotContain("Deleted Label Only", sentLabels);
        Assert.DoesNotContain("Grammar Label 51", sentLabels);
        Assert.Contains("Past-simple", sentLabels);

        Assert.Equal(3, result.Manifest.Proposals.Count);
        var p1 = result.Manifest.Proposals[0].Proposal;
        var p2 = result.Manifest.Proposals[1].Proposal;
        var p3 = result.Manifest.Proposals[2].Proposal;

        // Canonical existing spelling reused without emitting TAXONOMY_ADJUSTED
        Assert.Equal("Past-simple", p1.Question!.DetailLabel);
        Assert.DoesNotContain(p1.Warnings, w => w.StartsWith("TAXONOMY_", StringComparison.Ordinal));

        // >40 chars truncated cleanly on word boundary <=40 chars, without TAXONOMY_ADJUSTED
        Assert.NotNull(p2.Question!.DetailLabel);
        Assert.True(p2.Question.DetailLabel!.Length <= 40);
        Assert.DoesNotContain(p2.Warnings, w => w.StartsWith("TAXONOMY_", StringComparison.Ordinal));

        // Blank/null becomes null and stays non-blocking
        Assert.Null(p3.Question!.DetailLabel);
        Assert.DoesNotContain(p3.Warnings, w => w.StartsWith("TAXONOMY_", StringComparison.Ordinal));
    }

    [Fact]
    public async Task RunCatalogDocumentJobHandler_InvalidSkill_RejectsWithSkillInvalid()
    {
        var fx = new AiJobFixture();
        fx.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CatalogGenerationResult(
                "gemini-test",
                "catalog-document-v6",
                [AiJobFixture.QuestionProposal("p1", "Past simple", "Bad skill question.", "She went home.", skillCode: "Grammar", skillId: 999)],
                false));

        var result = await fx.RunAsync();

        Assert.Empty(result.Manifest.Proposals);
        Assert.Equal(1, result.Manifest.RejectedProposals);
        Assert.Equal(1, result.Manifest.RejectionReasons!["SKILL_INVALID"]);
        Assert.False(result.Manifest.RejectionReasons.ContainsKey("TAXONOMY_INVALID"));
    }

    [Fact]
    public async Task CheckAndApprove_AllowsLabelLessAndLegacyParentObjectiveLink_WithoutTaxonomyErrors()
    {
        var now = DateTimeOffset.UtcNow;
        var db = new Mock<IApplicationDbContext>();
        var user = new Mock<ICurrentUserService>();
        var reviewer = new Mock<ICatalogAiReviewer>();
        user.SetupGet(x => x.IsAuthenticated).Returns(true);
        user.SetupGet(x => x.UserId).Returns("19");

        var question = new QuestionContentVersion
        {
            Id = 500,
            QuestionId = 500,
            BankId = 4,
            FamilyId = 10,
            SkillAreaId = 6,
            VersionNumber = 1,
            Type = nameof(QuestionType.SingleChoice),
            Prompt = "She ____ to school yesterday.",
            TargetCefr = "A2",
            ReviewStatus = "Draft",
            EligibilityStatus = "Unvalidated",
            IsCurrentForSelection = false,
            CreatedBy = 19,
            UpdatedAt = now,
            ExplanationJson = """{"rationale":"Yesterday refers to a finished past action."}"""
        };
        var opts = new List<QuestionVersionOption>
        {
            new() { Id = 1, QuestionVersionId = 500, OptionKey = "A", Content = "walked", DisplayOrder = 0, IsCorrect = true },
            new() { Id = 2, QuestionVersionId = 500, OptionKey = "B", Content = "walks", DisplayOrder = 1, IsCorrect = false }
        };
        question.Options.Add(opts[0]);
        question.Options.Add(opts[1]);

        var set = new QuestionSetVersion
        {
            Id = 5500,
            BankId = 4,
            SetKey = "single:500",
            VersionNumber = 1,
            Title = question.Prompt,
            ReviewStatus = "Draft",
            EligibilityStatus = "Unvalidated",
            IsCurrentForSelection = false,
            CreatedBy = 19,
            UpdatedAt = now
        };
        var item = new QuestionSetItem
        {
            BankId = 4,
            SetVersionId = 5500,
            SetVersion = set,
            QuestionVersionId = 500,
            QuestionVersion = question,
            DisplayOrder = 0
        };
        set.Items.Add(item);

        var checks = new List<ContentQualityCheck>();
        var reviews = new List<QuestionReviewDecision>();
        var parentObjective = new LearningObjective { Id = 77, Code = "GRM-ROOT", SkillAreaId = 6, ParentId = null, LabelEn = "Grammar Root", LabelVi = "Ngữ pháp", IsActive = true };
        var legacyLink = new QuestionObjectiveLink { QuestionVersionId = 500, ObjectiveId = 77, IsPrimary = true };

        db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
        db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        db.Setup(x => x.ReloadCatalogSealedContentAsync(It.IsAny<IReadOnlyCollection<long>>(), It.IsAny<CancellationToken>()))
            .Callback<IReadOnlyCollection<long>, CancellationToken>((_, _) =>
            {
                set.SealedAt = DateTimeOffset.UtcNow;
                set.ContentHash = "sealed-set";
                question.SealedAt = set.SealedAt;
                question.ContentHash = "sealed-q";
            })
            .Returns(Task.CompletedTask);
        db.SetupGet(x => x.Users).Returns(new[] { new User { Id = 19, Role = UserRole.Coordinator, Status = UserStatus.Active, FullName = "Coordinator" } }.BuildMockDbSet().Object);
        db.SetupGet(x => x.CatalogBanks).Returns(new[] { new CatalogBank { BankId = 4, Status = "Active", ManagementScope = "CoordinatorShared", Bank = new QuestionBank { Id = 4, Type = BankType.Placement, Name = "Placement" } } }.BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionBanks).Returns(new[] { new QuestionBank { Id = 4, Type = BankType.Placement, Name = "Placement" } }.BuildMockDbSet().Object);
        db.SetupGet(x => x.SkillAreas).Returns(new[] { new SkillArea { Id = 6, Name = "Grammar" } }.BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionContentVersions).Returns(new[] { question }.BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionVersionOptions).Returns(opts.BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionSetVersions).Returns(new[] { set }.BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionSetItems).Returns(new[] { item }.BuildMockDbSet().Object);
        db.SetupGet(x => x.ContentStimulusVersions).Returns(new List<ContentStimulusVersion>().BuildMockDbSet().Object);
        db.SetupGet(x => x.LearningObjectives).Returns(new[] { parentObjective }.BuildMockDbSet().Object);
        db.SetupGet(x => x.ContentTopics).Returns(new List<ContentTopic>().BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionObjectiveLinks).Returns(new[] { legacyLink }.BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionTopicLinks).Returns(new List<QuestionTopicLink>().BuildMockDbSet().Object);
        db.SetupGet(x => x.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
        db.SetupGet(x => x.ContentJobs).Returns(new List<ContentJob>().BuildMockDbSet().Object);
        db.SetupGet(x => x.ContentSourceReferences).Returns(new List<ContentSourceReference>().BuildMockDbSet().Object);
        db.SetupGet(x => x.SourceSegments).Returns(new List<SourceSegment>().BuildMockDbSet().Object);
        db.SetupGet(x => x.SourceDocumentVersions).Returns(new List<SourceDocumentVersion>().BuildMockDbSet().Object);
        db.SetupGet(x => x.ContentQualityChecks).Returns(WrapList(checks, c => c.Id = 900 + checks.Count + 1));
        db.SetupGet(x => x.QuestionReviewDecisions).Returns(WrapList(reviews, r => r.Id = 100 + reviews.Count + 1));
        db.SetupGet(x => x.QuestionSetReviewDecisions).Returns(new List<QuestionSetReviewDecision>().BuildMockDbSet().Object);

        reviewer.Setup(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CatalogAiCheckResult("Succeeded", "gemini-test", "catalog-blind-explanation-classification-v5", []));

        var check = await new CheckCatalogEntryHandler(db.Object, user.Object, reviewer.Object)
            .Handle(new CheckCatalogEntryCommand(BankType.Placement, "q-500"), default);

        Assert.Equal("Succeeded", check.ExecutionStatus);
        Assert.DoesNotContain(check.Findings, f => f.Code == "CATALOG_OBJECTIVE_NOT_LEAF");
        Assert.DoesNotContain(check.Findings, f => f.Severity == "blocker");

        await new ApproveCatalogEntryHandler(db.Object, user.Object)
            .Handle(new ApproveCatalogEntryCommand(BankType.Placement, "q-500", question.UpdatedAt, check.Id, "Clean approval"), default);

        Assert.Equal("Approved", question.ReviewStatus);
        Assert.Equal("Eligible", question.EligibilityStatus);
        Assert.True(question.IsCurrentForSelection);
    }

    private sealed class CapturingHttpHandler(params string[] replies) : HttpMessageHandler
    {
        public List<string> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(await request.Content!.ReadAsStringAsync(ct));
            var inner = replies[Requests.Count - 1];
            var wrapped = JsonSerializer.Serialize(new
            {
                candidates = new[] { new { content = new { parts = new[] { new { text = inner } } } } }
            });
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(wrapped, Encoding.UTF8, "application/json")
            };
        }
    }

    private sealed class AiJobFixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();
        public Mock<ICatalogQuestionGenerator> Generator { get; } = new();
        public List<QuestionContentVersion> QuestionVersions { get; } = [];
        public List<QuestionDetailLabel> DetailLabels { get; } = [];
        public ContentJob Job { get; }

        private readonly RunCatalogDocumentJobHandler handler;

        public AiJobFixture()
        {
            var settings = new CatalogDocumentSettings("GenerateQuestions", [10], ["Grammar"], ["A2", "B1"], 10, "", false, "manual", false);
            Job = new ContentJob
            {
                Id = 1,
                Kind = "CatalogDocument",
                BankId = 4,
                Status = "Queued",
                ParametersJson = CatalogDocumentJobs.Write(settings)
            };

            User.SetupGet(x => x.IsAuthenticated).Returns(true);
            User.SetupGet(x => x.UserId).Returns("19");

            Db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
            Db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Db.SetupGet(x => x.Users).Returns(new[] { new User { Id = 19, Role = UserRole.Coordinator, Status = UserStatus.Active, FullName = "Coordinator" } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.CatalogBanks).Returns(new[] { new CatalogBank { BankId = 4, Status = "Active", ManagementScope = "CoordinatorShared", Bank = new QuestionBank { Id = 4, Type = BankType.Placement, Name = "Placement" } } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionBanks).Returns(new[] { new QuestionBank { Id = 4, Type = BankType.Placement, Name = "Placement" } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.ContentJobs).Returns(new[] { Job }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.ContentJobSources).Returns(new[] { new ContentJobSource { ContentJobId = 1, DocumentVersionId = 10 } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.SourceDocumentVersions).Returns(new[] { new SourceDocumentVersion { Id = 10, BankId = 4, Citation = "lesson.txt" } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.SourceSegments).Returns(new[] { new SourceSegment { Id = 1, DocumentVersionId = 10, ExtractedText = "She went home. The house in which he lived collapsed. They arrived at noon." } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.SkillAreas).Returns(new[] { new SkillArea { Id = 6, Name = "Grammar" } }.BuildMockDbSet().Object);
            Db.SetupGet(x => x.LearningObjectives).Returns(new List<LearningObjective>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.ContentTopics).Returns(new List<ContentTopic>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionContentVersions).Returns(WrapList(QuestionVersions));
            Db.SetupGet(x => x.QuestionDetailLabels).Returns(WrapList(DetailLabels));

            handler = new RunCatalogDocumentJobHandler(Db.Object, User.Object, Generator.Object);
        }

        public void AddQuestionLabel(long questionId, int skillId, string label, DateTimeOffset updatedAt, DateTimeOffset? deletedAt = null)
        {
            QuestionVersions.Add(new QuestionContentVersion
            {
                Id = questionId,
                QuestionId = questionId,
                BankId = 4,
                FamilyId = 10,
                SkillAreaId = skillId,
                VersionNumber = 1,
                Prompt = $"Q-{questionId}",
                ReviewStatus = "Approved",
                EligibilityStatus = "Eligible",
                IsCurrentForSelection = deletedAt is null,
                UpdatedAt = updatedAt,
                DeletedAt = deletedAt
            });

            if (DetailLabels.All(l => l.QuestionId != questionId))
            {
                DetailLabels.Add(new QuestionDetailLabel
                {
                    QuestionId = questionId,
                    BankId = 4,
                    SkillAreaId = skillId,
                    Label = label,
                    LabelKey = CatalogDetailLabel.ToKey(label),
                    CreatedAt = updatedAt,
                    UpdatedAt = updatedAt,
                    UpdatedBy = 19
                });
            }
        }

        public static CatalogGeneratedProposal QuestionProposal(
            string id,
            string? detailLabel,
            string prompt,
            string quote,
            string skillCode = "Grammar",
            int skillId = 6) =>
            new(id, "question", new CatalogQuestionInput
            {
                SkillCode = skillCode,
                SkillAreaId = skillId,
                Prompt = prompt,
                TargetCefr = "A2",
                DetailLabel = detailLabel,
                Options = [new("A", "answer", 0, true), new("B", "distractor", 1, false)],
                Explanation = new("Source explanation.")
            }, null, [new(1, quote)], []);

        public Task<CatalogDocumentJobDto> RunAsync() => handler.Handle(new(BankType.Placement, Job.Id, null), default);
    }

    private static DbSet<T> WrapList<T>(List<T> items, Action<T>? onAdd = null) where T : class
    {
        var mock = items.BuildMockDbSet();
        mock.Setup(s => s.Add(It.IsAny<T>())).Callback<T>(e =>
        {
            onAdd?.Invoke(e);
            items.Add(e);
        });
        return mock.Object;
    }
}