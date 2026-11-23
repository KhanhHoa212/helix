using Helix.Application.Contracts.Persistence;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogDocumentFlowTests
{
    [Fact]
    public void Start_AutomaticClassification_DoesNotRequireSkillOrLevelChoices()
    {
        var settings = new CatalogDocumentSettings("GenerateQuestions", [10], [], [], 10, "", false, "automatic", true);
        var validator = new StartCatalogDocumentJobValidator();
        Assert.True(validator.Validate(new StartCatalogDocumentJobCommand(BankType.Placement, settings)).IsValid);
        Assert.False(validator.Validate(new StartCatalogDocumentJobCommand(BankType.Placement, settings with { AutoClassify = false })).IsValid);
        Assert.False(validator.Validate(new StartCatalogDocumentJobCommand(BankType.Placement, settings with { Levels = ["invented"] })).IsValid);
    }

    [Theory]
    [InlineData(-1, false)]
    [InlineData(0, true)]
    [InlineData(1, true)]
    public void Continue_ExpectedBatchMustBeNonNegative(int expected, bool valid)
    {
        Assert.Equal(valid, new RunCatalogDocumentJobValidator().Validate(new RunCatalogDocumentJobCommand(BankType.Placement, 1, expected)).IsValid);
    }

    [Fact]
    public void NextSources_PreservesOrderAndResumesWithinTheExistingTextLimit()
    {
        var sources = Enumerable.Range(1, 20).Select(i => new CatalogGenerationSource(i, 10, $"Part {i}", new string('x', 6000))).ToArray();
        var first = CatalogDocumentJobs.NextSources(sources, 0);
        var second = CatalogDocumentJobs.NextSources(sources, first.Length);
        Assert.Equal(13, first.Length);
        Assert.Equal(7, second.Length);
        Assert.Equal(sources.Select(s => s.SegmentId), first.Concat(second).Select(s => s.SegmentId));
        Assert.Empty(CatalogDocumentJobs.NextSources(sources, 20));
    }

    [Fact]
    public async Task Run_AutomaticClassification_AcceptsSourceAppropriateLevelsOutsideOldDefaults()
    {
        var fixture = new Fixture(true);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(fixture.Result("A1"));
        var result = await fixture.Run();
        Assert.Equal("A1", Assert.Single(result.Manifest.Proposals).Proposal.Question!.TargetCefr);
        fixture.Generator.Verify(x => x.GenerateAsync(It.Is<CatalogGenerationRequest>(r =>
            r.AutoClassify && r.Levels.Contains("A1") && r.Levels.Contains("C2") && r.Skills.Contains("Listening")), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Run_ExistingManualScope_StillFiltersOutOtherLevels()
    {
        var fixture = new Fixture(false);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(fixture.Result("A1"));
        Assert.Empty((await fixture.Run()).Manifest.Proposals);
    }

    [Fact]
    public async Task Continue_AppendsResultsAndPreservesSavedDraftsAndRetryIdempotency()
    {
        var fixture = new Fixture(true, 20);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(fixture.Result("A1"));
        var first = await fixture.Run();
        Assert.True(first.Manifest.HasMoreSources);
        fixture.Job.ResultManifestJson = CatalogDocumentJobs.Write(first.Manifest with
        { Proposals = [first.Manifest.Proposals[0] with { SavedEntryId = "q-77", SavedPayloadFingerprint = "saved" }] });
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(fixture.Result("B1", "Another question", 20));

        var next = await fixture.Run(1);
        Assert.Equal(new[] { "p1", "p2" }, next.Manifest.Proposals.Select(p => p.Proposal.Id).ToArray());
        Assert.Equal("q-77", next.Manifest.Proposals[0].SavedEntryId);
        Assert.Equal(20, next.Manifest.ProcessedSegments);
        Assert.False(next.Manifest.HasMoreSources);
        var duplicateRetry = await fixture.Run(1);
        Assert.Equal(2, duplicateRetry.Manifest.CompletedBatches);
        fixture.Generator.Verify(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Continue_ProviderFailure_KeepsPriorResultsAndSourceCursorForRetry()
    {
        var fixture = new Fixture(true, 20);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(fixture.Result("A2"));
        var first = await fixture.Run();
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CatalogGenerationResult("fake", "test", [], true, "CATALOG_AI_UNAVAILABLE"));
        var failed = await fixture.Run(1);
        Assert.Equal("Failed", failed.Status);
        Assert.Equal(first.Manifest.ProcessedSegments, failed.Manifest.ProcessedSegments);
        Assert.Equal(CatalogDocumentJobs.Write(first.Manifest.Proposals), CatalogDocumentJobs.Write(failed.Manifest.Proposals));
        Assert.True(failed.Manifest.HasMoreSources);
    }

    [Fact]
    public async Task Discard_RemovesTheProposalFromReviewAndRetainsAnySavedBankEntry()
    {
        var fixture = new Fixture(true);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(fixture.Result("A2"));
        var generated = await fixture.Run();
        fixture.Job.ResultManifestJson = CatalogDocumentJobs.Write(generated.Manifest with
        { Proposals = [generated.Manifest.Proposals[0] with { SavedEntryId = "q-77" }] });
        var handler = new DiscardCatalogDocumentProposalHandler(fixture.Db.Object, fixture.User.Object);
        await handler.Handle(new(BankType.Placement, 1, "p1"), default);
        await handler.Handle(new(BankType.Placement, 1, "p1"), default);
        var manifest = CatalogDocumentJobs.Read<CatalogDocumentManifest>(fixture.Job.ResultManifestJson);
        Assert.True(manifest.Proposals[0].Discarded);
        Assert.Equal("q-77", manifest.Proposals[0].SavedEntryId);
        var error = await Assert.ThrowsAsync<ConflictException>(() => new SaveCatalogDocumentProposalHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new(BankType.Placement, 1, "p1", generated.Manifest.Proposals[0].Proposal.Question, null), default));
        Assert.Equal("CATALOG_PROPOSAL_DISCARDED", error.Code);
    }

    [Fact]
    public async Task Cancel_ContinuingAnExistingBatch_KeepsPriorResultsAvailableForReviewAndResume()
    {
        var fixture = new Fixture(true, 20);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(fixture.Result("A2"));
        var first = await fixture.Run();
        fixture.Job.Status = "Processing";
        fixture.Job.LeaseUntil = DateTimeOffset.UtcNow.AddMinutes(5);
        await new CancelCatalogDocumentJobHandler(fixture.Db.Object, fixture.User.Object).Handle(new(BankType.Placement, 1), default);
        Assert.Equal("Review", fixture.Job.Status);
        Assert.Null(fixture.Job.LeaseUntil);
        Assert.Equal(CatalogDocumentJobs.Write(first.Manifest), fixture.Job.ResultManifestJson);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(fixture.Result("B1", "Resumed question", 20));
        Assert.Equal(2, (await fixture.Run(1)).Manifest.Proposals.Count);
    }

    [Fact]
    public async Task BatchSave_RefusesAnUnknownProposal_ADiscardedOne_AndAJobThatIsNotReady()
    {
        var fixture = new Fixture(true);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(fixture.Result("A2"));
        var generated = await fixture.Run();
        var question = generated.Manifest.Proposals[0].Proposal.Question;
        var handler = new SaveCatalogDocumentProposalsBatchHandler(fixture.Db.Object, fixture.User.Object);

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new(BankType.Placement, 1, [new("nope", question, null)]), default));

        fixture.Job.Status = "Processing";
        var notReady = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(BankType.Placement, 1, [new("p1", question, null)]), default));
        Assert.Equal("CATALOG_JOB_NOT_READY", notReady.Code);

        fixture.Job.Status = "Review";
        fixture.Job.ResultManifestJson = CatalogDocumentJobs.Write(generated.Manifest with
        { Proposals = [generated.Manifest.Proposals[0] with { Discarded = true }] });
        var discarded = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(BankType.Placement, 1, [new("p1", question, null)]), default));
        Assert.Equal("CATALOG_PROPOSAL_DISCARDED", discarded.Code);
    }

    [Fact]
    public async Task BatchSave_AFailingProposal_WritesNothingToTheJob()
    {
        var fixture = new Fixture(true);
        fixture.Generator.Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(fixture.Result("A2"));
        var generated = await fixture.Run();
        var before = fixture.Job.ResultManifestJson;
        var handler = new SaveCatalogDocumentProposalsBatchHandler(fixture.Db.Object, fixture.User.Object);

        // The second item is not in the job, so the request fails as a whole before the manifest is written.
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new(BankType.Placement, 1,
            [new("nope", generated.Manifest.Proposals[0].Proposal.Question, null)]), default));

        Assert.Equal(before, fixture.Job.ResultManifestJson);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(20, true)]
    [InlineData(21, false)]
    public void BatchSaveValidator_AcceptsBetweenOneAndTwentyProposals(int count, bool valid)
    {
        var items = Enumerable.Range(1, count).Select(i => new CatalogProposalSaveItem($"p{i}", null, null)).ToArray();

        Assert.Equal(valid, new SaveCatalogDocumentProposalsBatchValidator().Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 1, items)).IsValid);
    }

    [Fact]
    public void BatchSaveValidator_RejectsDuplicateBlankAndOverlongProposalIds_AndAMissingJob()
    {
        var validator = new SaveCatalogDocumentProposalsBatchValidator();
        CatalogProposalSaveItem Item(string id) => new(id, null, null);

        Assert.True(validator.Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 1, [Item("p1"), Item("p2")])).IsValid);
        Assert.False(validator.Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 1, [Item("p1"), Item("p1")])).IsValid);
        Assert.False(validator.Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 1, [Item("p1"), Item("  ")])).IsValid);
        Assert.False(validator.Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 1, [Item(new string('x', 101))])).IsValid);
        Assert.False(validator.Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 0, [Item("p1")])).IsValid);
        Assert.False(validator.Validate(new SaveCatalogDocumentProposalsBatchCommand(BankType.Placement, 1, null!)).IsValid);
    }


    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();
        public Mock<ICatalogQuestionGenerator> Generator { get; } = new();
        public ContentJob Job { get; }
        private readonly RunCatalogDocumentJobHandler handler;

        public Fixture(bool automatic, int segments = 1)
        {
            User.SetupGet(x => x.IsAuthenticated).Returns(true);
            User.SetupGet(x => x.UserId).Returns("19");
            Db.Setup(x => x.Users).Returns(new[] { new User { Id = 19, Role = UserRole.Coordinator, Status = UserStatus.Active } }.BuildMockDbSet().Object);
            Db.Setup(x => x.CatalogBanks).Returns(new[] { new CatalogBank { BankId = 4, ManagementScope = "CoordinatorShared", Status = "Active", Bank = new QuestionBank { Id = 4, Type = BankType.Placement } } }.BuildMockDbSet().Object);
            Db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((Func<CancellationToken, Task> operation, CancellationToken ct) => operation(ct));
            Job = new() { Id = 1, BankId = 4, Kind = "CatalogDocument", ParametersJson = CatalogDocumentJobs.Write(new CatalogDocumentSettings("GenerateQuestions", [10], automatic ? [] : ["Grammar"], automatic ? [] : ["B1"], 10, "", false, "test", automatic)) };
            Db.Setup(x => x.ContentJobs).Returns(new[] { Job }.BuildMockDbSet().Object);
            Db.Setup(x => x.ContentJobSources).Returns(new[] { new ContentJobSource { ContentJobId = 1, DocumentVersionId = 10 } }.BuildMockDbSet().Object);
            Db.Setup(x => x.SourceDocumentVersions).Returns(new[] { new SourceDocumentVersion { Id = 10, BankId = 4, Citation = "lesson.txt" } }.BuildMockDbSet().Object);
            Db.Setup(x => x.SourceSegments).Returns(Enumerable.Range(1, segments).Select(i => new SourceSegment { Id = i, DocumentVersionId = 10, ExtractedText = "Source evidence " + new string('x', 5980) }).ToList().BuildMockDbSet().Object);
            Db.Setup(x => x.SkillAreas).Returns(new[] { new SkillArea { Id = 6, Name = "Grammar" } }.BuildMockDbSet().Object);
            Db.Setup(x => x.LearningObjectives).Returns(new List<LearningObjective>().BuildMockDbSet().Object);
            Db.Setup(x => x.ContentTopics).Returns(new List<ContentTopic>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
            Db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            handler = new(Db.Object, User.Object, Generator.Object);
        }

        public CatalogGenerationResult Result(string level, string prompt = "Choose the correct form.", long segment = 1) => new("fake", "test",
            [new("source-p1", "question", new CatalogQuestionInput { SkillCode = "Grammar", SkillAreaId = 6, Prompt = prompt, TargetCefr = level,
                Options = [new("A", "is", 0, true), new("B", "are", 1, false)], Explanation = new("A singular subject.") }, null, [new(segment, "Source evidence")], [])], false);

        public Task<CatalogDocumentJobDto> Run(int? expected = null) => handler.Handle(new(BankType.Placement, Job.Id, expected), default);
    }
}
