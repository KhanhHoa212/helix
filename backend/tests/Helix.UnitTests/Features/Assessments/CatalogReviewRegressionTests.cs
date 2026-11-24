using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogReviewRegressionTests
{
    [Fact]
    public void ReviewFingerprint_TranscriptChangesWithoutChangingAudio_InvalidatesTheCheck()
    {
        var question = new QuestionContentVersion { Id = 11, StimulusVersionId = 40 };
        var stimulus = new ContentStimulusVersion { Id = 40, Kind = "Listening", ContentHash = "same-audio", Transcript = "In the library." };
        var target = new ReviewTarget(new(), [question], null, stimulus);
        var original = target.Fingerprint;
        stimulus.Transcript = "In the hall.";
        Assert.NotEqual(original, target.Fingerprint);
        Assert.Equal("same-audio", stimulus.ContentHash);
    }

    [Fact]
    public async Task Approve_WithAnOldTranscriptCheck_RejectsBeforeSealing()
    {
        var fixture = new Fixture();
        fixture.Set.StimulusVersionId = fixture.Stimulus.Id;
        var target = new ReviewTarget(fixture.Set, [fixture.Question], null, fixture.Stimulus);
        var check = new ContentQualityCheck { Id = 80, SetVersionId = fixture.Set.Id,
            ContentFingerprint = target.Fingerprint, ExecutionStatus = "Succeeded" };
        fixture.Db.Setup(x => x.ContentQualityChecks).Returns(new[] { check }.BuildMockDbSet().Object);
        fixture.Stimulus.Transcript = "Changed transcript.";

        var error = await Assert.ThrowsAsync<ConflictException>(() => new ApproveCatalogEntryHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new(BankType.Placement, "set-50", fixture.Set.UpdatedAt, check.Id, "Reviewed audio"), default));

        Assert.Equal("CATALOG_CHECK_STALE", error.Code);
        Assert.Equal("Draft", fixture.Set.ReviewStatus);
        fixture.Db.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Edit_WithOlderClientPayload_PreservesTheExistingSource()
    {
        var fixture = new Fixture();
        var input = fixture.Input with { Id = fixture.Question.Id, ExpectedUpdatedAt = fixture.Question.UpdatedAt };
        var saved = await CatalogDraftWriter.QuestionAsync(fixture.Db.Object, input, 4, 19, null, default);
        Assert.Equal(333, saved.SourceSegmentId);
        Assert.Equal(5, saved.ContentJobId);
    }

    [Theory]
    [InlineData("8.What do you usually do ____ the weekend?", "What do you usually do ____ the weekend?")]
    [InlineData("  Question 31. Which word fits?  ", "Which word fits?")]
    [InlineData("Question 1:", "Question 1:")]
    [InlineData("3.14 is the value of pi. True or false?", "3.14 is the value of pi. True or false?")]
    public async Task Save_DropsTheSourceQuestionNumberFromAnyPrompt(string prompt, string expected)
    {
        var fixture = new Fixture();
        var saved = await CatalogDraftWriter.QuestionAsync(fixture.Db.Object,
            fixture.Input with { Id = fixture.Question.Id, ExpectedUpdatedAt = fixture.Question.UpdatedAt, Prompt = prompt }, 4, 19, null, default);
        Assert.Equal(expected, saved.Prompt);
    }

    [Fact]
    public async Task Edit_WithPreviouslyLostSourceId_RecoversItFromSavedEvidence()
    {
        var fixture = new Fixture();
        fixture.Question.SourceSegmentId = null;
        var saved = await CatalogDraftWriter.QuestionAsync(fixture.Db.Object,
            fixture.Input with { Id = fixture.Question.Id, ExpectedUpdatedAt = fixture.Question.UpdatedAt }, 4, 19, null, default);
        Assert.Equal(333, saved.SourceSegmentId);
    }

    [Fact]
    public async Task Successor_PreservesSourceReferencesAndTheOriginalVersion()
    {
        var fixture = new Fixture();
        fixture.Question.ReviewStatus = "Approved";
        fixture.Question.SealedAt = DateTimeOffset.UtcNow;
        var saved = await CatalogDraftWriter.QuestionAsync(fixture.Db.Object,
            fixture.Input with { SupersedesVersionId = fixture.Question.Id }, 4, 19, null, default);
        Assert.Equal(333, saved.SourceSegmentId);
        Assert.Contains(fixture.References, r => r.QuestionVersionId == saved.Id && r.SourceSegmentId == 333 && r.Quote == "Source evidence");
        Assert.Equal("Approved", fixture.Question.ReviewStatus);
        Assert.Equal(333, fixture.Question.SourceSegmentId);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-1")]
    [InlineData("2147483.648")]
    public void SetValidation_WithUnsupportedAudioDuration_ReturnsAFieldError(string duration)
    {
        var input = new CatalogSetInput { BankType = BankType.Placement, SkillCode = "Listening",
            Stimulus = new("Listening", "Club", null, "audio.mp3", "A transcript", decimal.Parse(duration, System.Globalization.CultureInfo.InvariantCulture), 2),
            Questions = [new() { BankType = BankType.Placement, SkillCode = "Listening" }] };
        var result = new SaveCatalogSetValidator().Validate(new SaveCatalogSetCommand(input));
        Assert.Contains(result.Errors, e => e.PropertyName == "Draft.Stimulus.DurationSeconds");
        Assert.True(new SaveCatalogSetValidator().Validate(new SaveCatalogSetCommand(input with
        { Stimulus = input.Stimulus with { DurationSeconds = CatalogStimulusInput.MaximumDurationSeconds } })).IsValid);
    }

    [Fact]
    public async Task RemovedSavedProposalLookup_ReturnsARecoverableConflict()
    {
        var fixture = new Fixture();
        fixture.Question.DeletedAt = DateTimeOffset.UtcNow;
        fixture.Set.DeletedAt = DateTimeOffset.UtcNow;
        var error = await Assert.ThrowsAsync<ConflictException>(() => CatalogDocumentJobs.EntryAsync(
            fixture.Db.Object, new QuestionBank { Id = 4, Type = BankType.Placement }, "q-11", default));
        Assert.Equal("CATALOG_SAVED_ENTRY_REMOVED", error.Code);
    }

    [Fact]
    public async Task CheckCatalogEntry_UnchangedFingerprint_ReusesCachedAiReviewWithoutReinvokingProvider()
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);
        var checks = new List<ContentQualityCheck>();
        var checkSet = checks.BuildMockDbSet();
        checkSet.Setup(x => x.Add(It.IsAny<ContentQualityCheck>())).Callback<ContentQualityCheck>(c =>
        {
            c.Id = checks.Count + 1;
            checks.Add(c);
        });
        fixture.Db.Setup(x => x.ContentQualityChecks).Returns(checkSet.Object);

        var reviewer = new Mock<ICatalogAiReviewer>();
        reviewer.Setup(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CatalogAiCheckResult("Succeeded", "gemini-2.5-flash", "catalog-blind-v3",
                [new CatalogQualityFinding("AI_LEVEL_DIFFERENCE", "warning", "Suggested B1", "B1", "questions.11.targetCefr")]));

        var handler = new CheckCatalogEntryHandler(fixture.Db.Object, fixture.User.Object, reviewer.Object);
        var first = await handler.Handle(new(BankType.Placement, "q-11"), default);
        var second = await handler.Handle(new(BankType.Placement, "q-11"), default);

        Assert.Equal(first.Id, second.Id);
        Assert.Single(second.Findings, f => f.Code == "AI_LEVEL_DIFFERENCE");
        reviewer.Verify(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("catalog-blind-v3", false)] // recorded before the tolerant quote check: the old warning is not reused
    [InlineData("catalog-blind-explanation-classification-v6", true)] // recorded by the tolerant check: kept
    public async Task CheckCatalogEntry_CachedQuoteWarning_IsReusedOnlyWhenTheTolerantCheckProducedIt(string promptVersion, bool keepsQuoteWarning)
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);
        var checks = new List<ContentQualityCheck>();
        var checkSet = checks.BuildMockDbSet();
        checkSet.Setup(x => x.Add(It.IsAny<ContentQualityCheck>())).Callback<ContentQualityCheck>(c =>
        {
            c.Id = checks.Count + 1;
            checks.Add(c);
        });
        fixture.Db.Setup(x => x.ContentQualityChecks).Returns(checkSet.Object);

        var reviewer = new Mock<ICatalogAiReviewer>();
        reviewer.Setup(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CatalogAiCheckResult("Succeeded", "gemini-2.5-flash", promptVersion,
            [
                new CatalogQualityFinding("AI_UNVERIFIED_QUOTE", "warning", "quote", null, "questions.11.source"),
                new CatalogQualityFinding("AI_LEVEL_DIFFERENCE", "warning", "Suggested B1", "B1", "questions.11.targetCefr")
            ]));

        var handler = new CheckCatalogEntryHandler(fixture.Db.Object, fixture.User.Object, reviewer.Object);
        var fresh = await handler.Handle(new(BankType.Placement, "q-11"), default);
        var reused = await handler.Handle(new(BankType.Placement, "q-11"), default);
        var reusedAgain = await handler.Handle(new(BankType.Placement, "q-11"), default);

        Assert.Contains(fresh.Findings, f => f.Code == "AI_UNVERIFIED_QUOTE"); // a fresh result is never filtered
        Assert.Equal(keepsQuoteWarning, reused.Findings.Any(f => f.Code == "AI_UNVERIFIED_QUOTE"));
        Assert.Single(reused.Findings, f => f.Code == "AI_LEVEL_DIFFERENCE");
        Assert.Equal(reused.Id, reusedAgain.Id); // the cleaned check is stored, so it is stable from then on
        reviewer.Verify(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task CheckCatalogEntriesBatch_MultipleEntries_BatchesAiReviewIntoSingleProviderCall()
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);

        var secondQuestion = new QuestionContentVersion
        {
            Id = 12, QuestionId = 22, BankId = 4, FamilyId = 32, SkillAreaId = 6,
            Prompt = "They ____ finished the project before Friday.", TargetCefr = "B1",
            ExplanationJson = """{"rationale":"Past perfect"}""", DuplicateFingerprint = "fp-12",
            UpdatedAt = DateTimeOffset.UtcNow,
            Options = [new() { OptionKey = "A", Content = "had", DisplayOrder = 0, IsCorrect = true },
                       new() { OptionKey = "B", Content = "have", DisplayOrder = 1, IsCorrect = false }]
        };
        var secondSet = new QuestionSetVersion { Id = 51, BankId = 4, UpdatedAt = DateTimeOffset.UtcNow };
        secondSet.Items.Add(new() { SetVersionId = 51, SetVersion = secondSet, QuestionVersionId = 12, QuestionVersion = secondQuestion, BankId = 4 });

        fixture.Db.Setup(x => x.QuestionContentVersions).Returns(new[] { fixture.Question, secondQuestion }.BuildMockDbSet().Object);
        fixture.Db.Setup(x => x.QuestionSetVersions).Returns(new[] { fixture.Set, secondSet }.BuildMockDbSet().Object);
        fixture.Db.Setup(x => x.QuestionObjectiveLinks).Returns(new[]
        {
            new QuestionObjectiveLink { Id = 1, QuestionVersionId = 11, ObjectiveId = 70, IsPrimary = true },
            new QuestionObjectiveLink { Id = 2, QuestionVersionId = 12, ObjectiveId = 70, IsPrimary = true }
        }.BuildMockDbSet().Object);

        var checks = new List<ContentQualityCheck>();
        var checkSet = checks.BuildMockDbSet();
        checkSet.Setup(x => x.Add(It.IsAny<ContentQualityCheck>())).Callback<ContentQualityCheck>(c =>
        {
            c.Id = checks.Count + 1;
            checks.Add(c);
        });
        fixture.Db.Setup(x => x.ContentQualityChecks).Returns(checkSet.Object);

        var reviewer = new Mock<ICatalogAiReviewer>();
        reviewer.Setup(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((IReadOnlyList<CatalogReviewQuestion> batch, CancellationToken _) =>
                new CatalogAiCheckResult("Succeeded", "gemini-2.5-flash", "catalog-blind-v3",
                    [new CatalogQualityFinding("AI_LEVEL_DIFFERENCE", "warning", "Suggested B2", "B2", $"questions.{batch[1].Id}.targetCefr")]));

        var handler = new CheckCatalogEntriesBatchHandler(fixture.Db.Object, fixture.User.Object, reviewer.Object);
        var result = await handler.Handle(new(BankType.Placement, ["q-11", "q-12"]), default);

        Assert.Equal(2, result.Count);
        Assert.Empty(result["q-11"].Findings);
        Assert.Single(result["q-12"].Findings, f => f.Code == "AI_LEVEL_DIFFERENCE");
        reviewer.Verify(x => x.ReviewAsync(It.Is<IReadOnlyList<CatalogReviewQuestion>>(q => q.Count == 2), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task CheckCatalogEntry_DoesNotQueryTheRetiredPracticeBank_AndKeepsExactDuplicateBlocking()
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);
        // An approved copy in the same bank still blocks: exact-duplicate detection is the fingerprint lookup, not the old Practice scan.
        var approvedCopy = new QuestionContentVersion { Id = 99, QuestionId = 98, BankId = 4, FamilyId = 97, SkillAreaId = 6,
            ReviewStatus = "Approved", DuplicateFingerprint = fixture.Question.DuplicateFingerprint };
        fixture.Db.Setup(x => x.QuestionContentVersions).Returns(new[] { fixture.Question, approvedCopy }.BuildMockDbSet().Object);
        var checks = new List<ContentQualityCheck>();
        var checkSet = checks.BuildMockDbSet();
        checkSet.Setup(x => x.Add(It.IsAny<ContentQualityCheck>())).Callback<ContentQualityCheck>(c =>
        {
            c.Id = checks.Count + 1;
            checks.Add(c);
        });
        fixture.Db.Setup(x => x.ContentQualityChecks).Returns(checkSet.Object);
        var reviewer = new Mock<ICatalogAiReviewer>();

        var result = await new CheckCatalogEntryHandler(fixture.Db.Object, fixture.User.Object, reviewer.Object)
            .Handle(new(BankType.Placement, "q-11"), default);

        Assert.Contains(result.Findings, f => f.Code == "CATALOG_DUPLICATE_IN_BANK" && f.Severity == "blocker");
        Assert.DoesNotContain(result.Findings, f => f.Code == "CATALOG_PREVIOUS_PRACTICE_EXPOSURE");
        // Legacy Practice rows are no longer read, so a review costs no extra round trip for them.
        fixture.Db.VerifyGet(x => x.Questions, Times.Never);
        fixture.Db.VerifyGet(x => x.AssessmentQuestions, Times.Never);
        reviewer.Verify(x => x.ReviewAsync(It.IsAny<IReadOnlyList<CatalogReviewQuestion>>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Approve_WithSkipAiCheck_ApprovesValidDraftWithoutQualityCheckReport()
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);
        fixture.Db.Setup(x => x.ContentQualityChecks).Returns(Array.Empty<ContentQualityCheck>().BuildMockDbSet().Object);
        fixture.Db.Setup(x => x.ReloadCatalogSealedContentAsync(It.IsAny<IReadOnlyCollection<long>>(), It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                fixture.Set.SealedAt = DateTimeOffset.UtcNow;
                fixture.Set.ContentHash = "hash-set";
                fixture.Question.SealedAt = DateTimeOffset.UtcNow;
                fixture.Question.ContentHash = "hash-q";
            })
            .Returns(Task.CompletedTask);

        var result = await new ApproveCatalogEntryHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new(BankType.Placement, "q-11", fixture.Question.UpdatedAt, 0, null, SkipAiCheck: true), default);

        Assert.Equal("q-11", result.EntryId);
        Assert.Equal("Approved", fixture.Set.ReviewStatus);
        Assert.Equal("Approved", fixture.Question.ReviewStatus);
        Assert.True(fixture.Question.IsCurrentForSelection);
    }

    [Fact]
    public async Task DeleteBatch_SoftDeletesSelectedSetsAndUnsharedQuestionsInOnePass()
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);
        fixture.Db.Setup(x => x.QuestionSetItems).Returns(fixture.Set.Items.ToArray().BuildMockDbSet().Object);

        var res = await new DeleteCatalogEntriesBatchHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new(BankType.Placement, [new CatalogDeleteItem("q-11", fixture.Question.UpdatedAt)]), default);

        Assert.Equal(1, res.DeletedCount);
        Assert.NotNull(fixture.Set.DeletedAt);
        Assert.NotNull(fixture.Question.DeletedAt);
        Assert.False(fixture.Set.IsCurrentForSelection);
        Assert.False(fixture.Question.IsCurrentForSelection);
    }

    [Fact]
    public async Task DeleteAllDrafts_SoftDeletesOnlyDraftsAndPreservesApprovedEntries()
    {
        var fixture = new Fixture();
        fixture.ConfigureValidPublishableQuestion(fixture.Question, fixture.Set);

        var approvedQuestion = new QuestionContentVersion
        {
            Id = 22, QuestionId = 202, BankId = 4, SkillAreaId = 6,
            ReviewStatus = "Approved", IsCurrentForSelection = true
        };
        var approvedSet = new QuestionSetVersion
        {
            Id = 60, SetKey = "approved-set", BankId = 4,
            ReviewStatus = "Approved", IsCurrentForSelection = true
        };
        approvedSet.Items.Add(new()
        {
            SetVersionId = approvedSet.Id, SetVersion = approvedSet,
            QuestionVersionId = approvedQuestion.Id, QuestionVersion = approvedQuestion, BankId = 4
        });

        fixture.Db.Setup(x => x.QuestionSetVersions).Returns(new[] { fixture.Set, approvedSet }.BuildMockDbSet().Object);
        fixture.Db.Setup(x => x.QuestionContentVersions).Returns(new[] { fixture.Question, approvedQuestion }.BuildMockDbSet().Object);
        fixture.Db.Setup(x => x.QuestionSetItems).Returns(
            fixture.Set.Items.Concat(approvedSet.Items).ToArray().BuildMockDbSet().Object);

        var res = await new DeleteAllCatalogDraftsHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new(BankType.Placement), default);

        Assert.Equal(1, res.DeletedCount);
        Assert.NotNull(fixture.Set.DeletedAt);
        Assert.NotNull(fixture.Question.DeletedAt);
        Assert.Null(approvedSet.DeletedAt);
        Assert.Null(approvedQuestion.DeletedAt);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();
        public QuestionContentVersion Question { get; } = new() { Id = 11, QuestionId = 21, BankId = 4, FamilyId = 31,
            SkillAreaId = 6, SourceSegmentId = 333, OriginKind = "AI", ContentJobId = 5, VersionNumber = 1, UpdatedAt = DateTimeOffset.UtcNow };
        public QuestionSetVersion Set { get; } = new() { Id = 50, BankId = 4, UpdatedAt = DateTimeOffset.UtcNow };
        public ContentStimulusVersion Stimulus { get; } = new() { Id = 40, Kind = "Listening", ContentHash = "same-audio", Transcript = "In the library." };
        public List<ContentSourceReference> References { get; } = [new() { Id = 1, QuestionVersionId = 11, SourceSegmentId = 333, Quote = "Source evidence" }];
        public CatalogQuestionInput Input => new() { BankType = BankType.Placement, SkillCode = "Grammar", SkillAreaId = 6,
            OriginKind = "AI", ContentJobId = 5, Options = [new("A", "Yes", 0, true), new("B", "No", 1, false)] };

        public void ConfigureValidPublishableQuestion(QuestionContentVersion question, QuestionSetVersion set)
        {
            set.StimulusVersionId = null;
            question.SourceSegmentId = null;
            question.Prompt = "She ____ to school every morning.";
            question.TargetCefr = "A2";
            question.ExplanationJson = """{"rationale":"Present simple routine"}""";
            question.DuplicateFingerprint = "fp-11";
            question.Options =
            [
                new() { OptionKey = "A", Content = "walks", DisplayOrder = 0, IsCorrect = true },
                new() { OptionKey = "B", Content = "walk", DisplayOrder = 1, IsCorrect = false }
            ];
            Db.Setup(x => x.LearningObjectives).Returns(new[]
            {
                new LearningObjective { Id = 70, SkillAreaId = 6, Code = "GRM-PRES", LabelEn = "Present Simple", IsActive = true }
            }.BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionObjectiveLinks).Returns(new[]
            {
                new QuestionObjectiveLink { Id = 1, QuestionVersionId = question.Id, ObjectiveId = 70, IsPrimary = true }
            }.BuildMockDbSet().Object);
        }

        public Fixture()
        {
            User.SetupGet(x => x.IsAuthenticated).Returns(true);
            User.SetupGet(x => x.UserId).Returns("19");
            Db.Setup(x => x.Users).Returns(new[] { new User { Id = 19, Role = UserRole.Coordinator, Status = UserStatus.Active } }.BuildMockDbSet().Object);
            Db.Setup(x => x.CatalogBanks).Returns(new[] { new CatalogBank { BankId = 4, ManagementScope = "CoordinatorShared", Status = "Active",
                Bank = new QuestionBank { Id = 4, Type = BankType.Placement } } }.BuildMockDbSet().Object);
            Db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((Func<CancellationToken, Task> operation, CancellationToken ct) => operation(ct));
            Set.Items.Add(new() { SetVersionId = Set.Id, SetVersion = Set, QuestionVersionId = Question.Id, QuestionVersion = Question, BankId = 4 });
            var questions = new List<QuestionContentVersion> { Question };
            var questionSet = questions.BuildMockDbSet();
            questionSet.Setup(x => x.Add(It.IsAny<QuestionContentVersion>())).Callback<QuestionContentVersion>(q => { q.Id = 100; questions.Add(q); });
            Db.Setup(x => x.QuestionContentVersions).Returns(questionSet.Object);
            Db.Setup(x => x.QuestionSetVersions).Returns(new[] { Set }.BuildMockDbSet().Object);
            Db.Setup(x => x.ContentStimulusVersions).Returns(new[] { Stimulus }.BuildMockDbSet().Object);
            Db.Setup(x => x.SkillAreas).Returns(new[] { new SkillArea { Id = 6, Name = "Grammar" } }.BuildMockDbSet().Object);
            Db.Setup(x => x.LearningObjectives).Returns(new List<LearningObjective>().BuildMockDbSet().Object);
            Db.Setup(x => x.ContentTopics).Returns(new List<ContentTopic>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionObjectiveLinks).Returns(new List<QuestionObjectiveLink>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionTopicLinks).Returns(new List<QuestionTopicLink>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionVersionOptions).Returns(new List<QuestionVersionOption>().BuildMockDbSet().Object);
            Db.Setup(x => x.ContentJobs).Returns(new[] { new ContentJob { Id = 5, BankId = 4 } }.BuildMockDbSet().Object);
            Db.Setup(x => x.SourceSegments).Returns(new List<SourceSegment>().BuildMockDbSet().Object);
            Db.Setup(x => x.SourceDocumentVersions).Returns(new List<SourceDocumentVersion>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionReviewDecisions).Returns(new List<QuestionReviewDecision>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionSetReviewDecisions).Returns(new List<QuestionSetReviewDecision>().BuildMockDbSet().Object);
            var referenceSet = References.BuildMockDbSet();
            referenceSet.Setup(x => x.Add(It.IsAny<ContentSourceReference>())).Callback<ContentSourceReference>(References.Add);
            Db.Setup(x => x.ContentSourceReferences).Returns(referenceSet.Object);
            Db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
    }
}
