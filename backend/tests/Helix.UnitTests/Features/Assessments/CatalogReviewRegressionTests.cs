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
        var target = new ReviewTarget(new(), [question], null, stimulus, "");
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
        var target = new ReviewTarget(fixture.Set, [fixture.Question], null, fixture.Stimulus, "");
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
