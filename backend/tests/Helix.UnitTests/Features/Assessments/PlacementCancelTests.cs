using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

/// <summary>Quitting a Placement test, and what happens to a test whose time has run out. A result is saved only once the
/// policy's minimum number of questions is answered; below that the test ends cancelled, with no result.</summary>
public class PlacementCancelTests
{
    private const long StudentId = 5;
    private static PlacementPolicyInput Policy => new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);

    private sealed class Fixture
    {
        public List<User> Users { get; } = [new User { Id = StudentId, FullName = "Student", Email = "student@example.invalid", Role = UserRole.Student, Status = UserStatus.Active }];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<AttemptDeliverySnapshot> Snapshots { get; } = [];
        public List<DeliveryBlock> Blocks { get; } = [];
        public List<ResultEstimate> Estimates { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        public Fixture(bool cancelSchema = true)
        {
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
            Context.SetupGet(c => c.AttemptDeliverySnapshots).Returns(MockDbSetFactory.Create(Snapshots).Object);
            Context.SetupGet(c => c.DeliveryBlocks).Returns(MockDbSetFactory.Create(Blocks).Object);
            Context.SetupGet(c => c.DeliveryItems).Returns(MockDbSetFactory.Create(new List<DeliveryItem>()).Object);
            Context.SetupGet(c => c.DeliveryResponses).Returns(MockDbSetFactory.Create(new List<DeliveryResponse>()).Object);
            Context.SetupGet(c => c.DeliveryResponseDrafts).Returns(MockDbSetFactory.Create(new List<DeliveryResponseDraft>()).Object);
            Context.SetupGet(c => c.PlacementItemPresentations).Returns(MockDbSetFactory.Create(new List<PlacementItemPresentation>()).Object);
            Context.SetupGet(c => c.QuestionContentVersions).Returns(MockDbSetFactory.Create(new List<QuestionContentVersion>()).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            Context.SetupGet(c => c.ResponseEvaluations).Returns(MockDbSetFactory.Create(new List<ResponseEvaluation>()).Object);
            Context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(Estimates).Object);
            Context.SetupGet(c => c.CatalogBanks).Returns(MockDbSetFactory.Create(new List<CatalogBank>()).Object);
            Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.HasPlacementCompletionSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.HasPlacementCancelSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(cancelSchema);
            Context.Setup(c => c.ExecutePlacementSessionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken ct) => operation(ct));
        }
        /// <summary>An in-progress test with one question on screen, started <paramref name="minutesAgo"/> minutes ago.</summary>
        public AssessmentAttempt Attempt(int minutesAgo, AttemptStatus status = AttemptStatus.InProgress)
        {
            var skills = AdaptivePlacementPolicy.Skills.Select((s, i) => (s, id: i + 1)).ToDictionary(x => x.s, x => x.id);
            var attempt = new AssessmentAttempt { Id = 1, StudentId = StudentId, AssessmentId = 1, Status = status,
                StartedAt = DateTimeOffset.UtcNow.AddMinutes(-minutesAgo) };
            Attempts.Add(attempt);
            Snapshots.Add(new AttemptDeliverySnapshot { AttemptId = 1, BlueprintVersionId = 1, AlgorithmVersion = AdaptivePlacementPolicy.Algorithm,
                PolicySnapshotJson = AdaptivePlacementPolicy.Snapshot(Policy, skills), ProgressRevision = 3 });
            Blocks.Add(new DeliveryBlock { Id = 10, AssessmentAttemptId = 1, Status = "Delivered", SequenceNo = 1 });
            return attempt;
        }
        public ICurrentUserService Student()
        {
            var actor = new Mock<ICurrentUserService>();
            actor.SetupGet(a => a.IsAuthenticated).Returns(true);
            actor.SetupGet(a => a.UserId).Returns(StudentId.ToString());
            return actor.Object;
        }
        public Task<AdaptivePlacementState> Cancel() =>
            new CancelAdaptivePlacementHandler(Context.Object, Student()).Handle(new CancelAdaptivePlacementCommand(1), CancellationToken.None);
        public Task<AdaptivePlacementState> Finish() =>
            new FinishAdaptivePlacementHandler(Context.Object, Student()).Handle(new FinishAdaptivePlacementCommand(1, 3, 10, []), CancellationToken.None);
        public Task<AdaptivePlacementAvailability> Availability() =>
            new GetAdaptivePlacementAvailabilityHandler(Context.Object, Student()).Handle(new GetAdaptivePlacementAvailabilityQuery(), CancellationToken.None);
    }

    [Fact]
    public async Task Cancel_WhileTimeRemains_EndsTheTestWithNoResultAndWithdrawsTheQuestion()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 5);

        var state = await f.Cancel();

        Assert.Equal(AttemptStatus.Cancelled, attempt.Status);
        Assert.NotNull(attempt.SubmittedAt);
        Assert.Equal("Invalidated", f.Blocks.Single().Status);
        Assert.Equal("Cancelled", state.Status);
        Assert.Null(state.Block);
    }

    [Theory]
    [InlineData(AttemptStatus.Graded, "Completed")]
    [InlineData(AttemptStatus.Expired, "Expired")]
    [InlineData(AttemptStatus.Cancelled, "Cancelled")]
    public async Task Cancel_WhenTheTestAlreadyEnded_ChangesNothingAndReportsHowItEnded(AttemptStatus ended, string reported)
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 5, ended);

        var state = await f.Cancel();

        Assert.Equal(ended, attempt.Status);
        Assert.Equal(reported, state.Status);
        Assert.Equal("Delivered", f.Blocks.Single().Status);
    }

    [Fact]
    public async Task Cancel_BeforeTheDatabaseCanRecordIt_RefusesWithAClearCodeAndLeavesTheTestRunning()
    {
        var f = new Fixture(cancelSchema: false); var attempt = f.Attempt(minutesAgo: 5);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Cancel());

        Assert.Equal("ADAPTIVE_CANCEL_SCHEMA_REQUIRED", error.Code);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status);
    }

    [Fact]
    public async Task Finish_BeforeTheMinimumIsAnswered_IsRefusedAndTheTestKeepsRunning()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 5);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Finish());

        Assert.Equal("ADAPTIVE_FINISH_TOO_EARLY", error.Code);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status);
        Assert.Empty(f.Estimates);
    }

    [Fact]
    public async Task Finish_AfterTheTimeRanOutWithTooLittleAnswered_CancelsInsteadOfSavingAResult()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);

        var state = await f.Finish();

        Assert.Equal(AttemptStatus.Cancelled, attempt.Status);
        Assert.Equal("Cancelled", state.Status);
        Assert.Empty(f.Estimates);
    }

    [Fact]
    public async Task Cancel_AfterTheTimeRanOutWithNothingAnswered_StillEndsWithNoResult()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);

        var state = await f.Cancel();

        Assert.Equal(AttemptStatus.Cancelled, attempt.Status);
        Assert.Equal("Cancelled", state.Status);
    }

    [Fact]
    public async Task Availability_OffersATestWithTimeLeftForResumingAndSaysWhenItEnds()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 10);

        var availability = await f.Availability();

        Assert.Equal(1, availability.ResumeAttemptId);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status);
        Assert.InRange(availability.ResumeExpiresAt!.Value, attempt.StartedAt.AddMinutes(30).AddSeconds(-1), attempt.StartedAt.AddMinutes(30).AddSeconds(1));
    }

    [Fact]
    public async Task Availability_DoesNotOfferATestWhoseTimeRanOut_AndSettlesItInstead()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);

        var availability = await f.Availability();

        Assert.Null(availability.ResumeAttemptId);
        Assert.Null(availability.ResumeExpiresAt);
        Assert.Equal(AttemptStatus.Cancelled, attempt.Status); // nothing was answered, so nothing to report
    }

    [Fact]
    public async Task Availability_WhenSettlingAnExpiredTestConflicts_StillAnswersWithoutOfferingIt()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);
        f.Context.Setup(c => c.ExecutePlacementSessionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new ConflictException("changed", "ADAPTIVE_CONTENT_CHANGED"));

        var availability = await f.Availability();

        Assert.Null(availability.ResumeAttemptId);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status); // the next read settles it
    }

    [Theory]
    [InlineData("StudentFinished", 23, false, AdaptivePlacementPolicy.Settlement.TooEarly)]
    [InlineData("StudentFinished", 24, false, AdaptivePlacementPolicy.Settlement.Finish)]
    [InlineData("TimeExpired", 23, true, AdaptivePlacementPolicy.Settlement.Cancel)]
    [InlineData("TimeExpired", 24, true, AdaptivePlacementPolicy.Settlement.Finish)]
    [InlineData("TimeExpired", 0, false, AdaptivePlacementPolicy.Settlement.Finish)] // the database cannot record a cancelled test yet
    [InlineData("PoolExhausted", 10, true, AdaptivePlacementPolicy.Settlement.Finish)]
    [InlineData("MaximumItems", 40, true, AdaptivePlacementPolicy.Settlement.Finish)]
    public void Settle_SavesAResultOnlyOnceEnoughWasAnswered(string reason, int answered, bool canCancel, AdaptivePlacementPolicy.Settlement expected) =>
        Assert.Equal(expected, AdaptivePlacementPolicy.Settle(reason, answered, Policy, canCancel));

    [Theory]
    [InlineData(AttemptStatus.InProgress, "Running")]
    [InlineData(AttemptStatus.Graded, "Completed")]
    [InlineData(AttemptStatus.Submitted, "Completed")]
    [InlineData(AttemptStatus.Expired, "Expired")]
    [InlineData(AttemptStatus.Cancelled, "Cancelled")]
    public void StatusOf_NamesEveryAttemptStatusForTheClient(AttemptStatus status, string name) =>
        Assert.Equal(name, AdaptivePlacementViews.StatusOf(status));

    [Fact]
    public void Model_AcceptsAndStoresTheCancelledStatus()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        // Check constraints are only kept in the design-time model.
        var attempts = db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(AssessmentAttempt))!;

        Assert.Contains("'cancelled'", attempts.GetCheckConstraints().Single(c => c.Name == "ck_attempts_status").Sql);
        var converter = attempts.FindProperty(nameof(AssessmentAttempt.Status))!.GetValueConverter()!;
        Assert.Equal("cancelled", converter.ConvertToProvider(AttemptStatus.Cancelled));
        Assert.Equal(AttemptStatus.Cancelled, converter.ConvertFromProvider("cancelled"));
    }
}
