using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

/// <summary>Two rules about what follows a saved Placement result: the student waits five days before a new test, and no
/// AI summary is requested for a result with too little of the student's work behind it.</summary>
public class PlacementRetakeAndFeedbackTests
{
    private const long StudentId = 5;
    private static PlacementPolicyInput Policy => new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);

    private sealed class Fixture
    {
        public List<User> Users { get; } = [new User { Id = StudentId, FullName = "Student", Email = "student@example.invalid", Role = UserRole.Student, Status = UserStatus.Active }];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<AttemptDeliverySnapshot> Snapshots { get; } = [];
        public List<ResultEstimate> Estimates { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        public Mock<IPlacementFeedbackGenerator> Generator { get; } = new();
        public Fixture()
        {
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
            Context.SetupGet(c => c.AttemptDeliverySnapshots).Returns(MockDbSetFactory.Create(Snapshots).Object);
            Context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(Estimates).Object);
            Context.SetupGet(c => c.PlacementResultFeedback).Returns(MockDbSetFactory.Create(new List<PlacementResultFeedback>()).Object);
            Context.SetupGet(c => c.DeliveryBlocks).Returns(MockDbSetFactory.Create(new List<DeliveryBlock>()).Object);
            Context.SetupGet(c => c.CatalogBanks).Returns(MockDbSetFactory.Create(new List<CatalogBank>()).Object);
            Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.HasPlacementCompletionSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        }
        /// <summary>A finished test whose result was saved <paramref name="daysAgo"/> days ago, with the given answers per skill.</summary>
        public AssessmentAttempt Result(int daysAgo, string? level, params int[] answeredPerSkill)
        {
            var id = Attempts.Count + 1;
            var attempt = new AssessmentAttempt { Id = id, StudentId = StudentId, AssessmentId = 1, Status = AttemptStatus.Graded,
                StartedAt = DateTimeOffset.UtcNow.AddDays(-daysAgo).AddHours(-1) };
            Attempts.Add(attempt);
            var skills = AdaptivePlacementPolicy.Skills.Select((s, i) => (s, id: i + 1)).ToDictionary(x => x.s, x => x.id);
            Snapshots.Add(new AttemptDeliverySnapshot { AttemptId = id, BlueprintVersionId = 1, AlgorithmVersion = AdaptivePlacementPolicy.Algorithm,
                PolicySnapshotJson = AdaptivePlacementPolicy.Snapshot(Policy, skills) });
            var evidence = AdaptivePlacementPolicy.Write(new AdaptivePlacementResult(id, StudentId, DateTimeOffset.UtcNow, "Completed", "StudentFinished",
                level is null ? "InsufficientEvidence" : "Provisional", level, 3, 10, AdaptivePlacementPolicy.Algorithm,
                answeredPerSkill.Select((count, i) => new PlacementSkillEvidence(i + 1, $"Skill{i + 1}", count, 0, count, null, [])).ToArray()));
            Estimates.Add(new ResultEstimate { Id = id, AttemptId = id, IsCurrent = true, MethodVersion = AdaptivePlacementPolicy.Algorithm,
                EstimationStatus = level is null ? "InsufficientEvidence" : "Provisional", EstimatedCefr = level, EvidenceSummaryJson = evidence,
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-daysAgo) });
            return attempt;
        }
        public ICurrentUserService Student()
        {
            var actor = new Mock<ICurrentUserService>();
            actor.SetupGet(a => a.IsAuthenticated).Returns(true);
            actor.SetupGet(a => a.UserId).Returns(StudentId.ToString());
            return actor.Object;
        }
        public Task<AdaptivePlacementAvailability> Availability() =>
            new GetAdaptivePlacementAvailabilityHandler(Context.Object, Student()).Handle(new GetAdaptivePlacementAvailabilityQuery(), CancellationToken.None);
        public Task<PlacementFeedbackView> Generate(long attempt) =>
            new GeneratePlacementFeedbackHandler(Context.Object, Student(), Generator.Object).Handle(new GeneratePlacementFeedbackCommand(attempt, "en"), CancellationToken.None);
        public Task<PlacementFeedbackView> Read(long attempt) =>
            new GetPlacementFeedbackHandler(Context.Object, Student()).Handle(new GetPlacementFeedbackQuery(attempt, "en"), CancellationToken.None);
    }

    // The wait is a single constant that is 0 while the test is being tested and 5 days for students. Every expectation below
    // is worked out from it, so these tests hold for either value; the agreed five-day arithmetic is pinned separately.
    private static DateTimeOffset? ExpectedRetake(DateTimeOffset saved) =>
        saved + AdaptivePlacementPolicy.RetakeCooldown > DateTimeOffset.UtcNow ? saved + AdaptivePlacementPolicy.RetakeCooldown : null;

    private static void AssertWithin(DateTimeOffset? expected, DateTimeOffset? actual)
    {
        if (expected is null) { Assert.Null(actual); return; }
        Assert.NotNull(actual);
        Assert.InRange(actual!.Value, expected.Value.AddMinutes(-1), expected.Value.AddMinutes(1));
    }

    [Fact]
    public void Retake_FiveDaysAfterTheResultWasSaved_IsTheAgreedRule()
    {
        var saved = DateTimeOffset.Parse("2026-11-17T08:00:00Z");

        Assert.Equal(DateTimeOffset.Parse("2026-11-22T08:00:00Z"), AdaptivePlacementPolicy.RetakeAvailableAt(saved, TimeSpan.FromDays(5)));
        Assert.Equal(saved, AdaptivePlacementPolicy.RetakeAvailableAt(saved, TimeSpan.Zero));
    }

    [Fact]
    public void Retake_WaitConstant_MatchesItsDays() =>
        Assert.Equal(TimeSpan.FromDays(AdaptivePlacementPolicy.RetakeCooldownDays), AdaptivePlacementPolicy.RetakeCooldown);

    [Fact]
    public async Task Availability_AfterARecentResult_SaysWhenANewTestCanStartOnlyWhileTheWaitRuns()
    {
        var f = new Fixture(); var attempt = f.Result(daysAgo: 2, level: "A2", 8, 8, 8);

        var availability = await f.Availability();

        Assert.Equal(attempt.Id, availability.LatestResultAttemptId);
        AssertWithin(ExpectedRetake(f.Estimates.Single().CreatedAt), availability.RetakeAvailableAt);
    }

    [Theory]
    [InlineData(5.5)]
    [InlineData(30)]
    public async Task Availability_OnceTheWaitIsOver_HoldsNothingBack(double daysAgo)
    {
        var f = new Fixture(); f.Result((int)Math.Ceiling(daysAgo), level: "A2", 8, 8, 8);
        f.Estimates.Single().CreatedAt = DateTimeOffset.UtcNow.AddDays(-daysAgo);

        var availability = await f.Availability();

        AssertWithin(ExpectedRetake(f.Estimates.Single().CreatedAt), availability.RetakeAvailableAt);
        Assert.NotNull(availability.LatestResultAttemptId);
    }

    [Fact]
    public async Task Availability_WithOnlyACancelledTest_HasNoWaitBecauseNoResultWasSaved()
    {
        var f = new Fixture();
        f.Attempts.Add(new AssessmentAttempt { Id = 1, StudentId = StudentId, AssessmentId = 1, Status = AttemptStatus.Cancelled, StartedAt = DateTimeOffset.UtcNow.AddHours(-3) });

        var availability = await f.Availability();

        Assert.Null(availability.RetakeAvailableAt);
        Assert.Null(availability.LatestResultAttemptId);
    }

    [Fact]
    public async Task Availability_TheWaitStartsFromTheNewestResultOnly()
    {
        var f = new Fixture();
        f.Result(daysAgo: 40, level: "A1", 8, 8, 8);
        var newest = f.Result(daysAgo: 1, level: "A2", 8, 8, 8);

        var availability = await f.Availability();

        Assert.Equal(newest.Id, availability.LatestResultAttemptId);
        AssertWithin(ExpectedRetake(f.Estimates.Single(e => e.AttemptId == newest.Id).CreatedAt), availability.RetakeAvailableAt);
    }

    [Fact]
    public async Task Availability_WithNoResult_HasNoLevel()
    {
        var availability = await new Fixture().Availability();

        Assert.Null(availability.CurrentLevel);
        Assert.Null(availability.LatestLevel);
        Assert.False(availability.LevelHolding);
    }

    [Fact]
    public async Task Availability_ALowerNewestResult_IsHeldAndTheConfirmedLevelStays()
    {
        var f = new Fixture();
        f.Result(daysAgo: 40, level: "B2", 8, 8, 8);
        f.Result(daysAgo: 1, level: "A2", 8, 8, 8);

        var availability = await f.Availability();

        Assert.Equal("B2", availability.CurrentLevel);
        Assert.Equal("A2", availability.LatestLevel);
        Assert.True(availability.LevelHolding);
    }

    [Fact]
    public async Task Availability_ASecondLowerResult_BringsTheLevelDown()
    {
        var f = new Fixture();
        f.Result(daysAgo: 60, level: "B2", 8, 8, 8);
        f.Result(daysAgo: 30, level: "A2", 8, 8, 8);
        f.Result(daysAgo: 1, level: "B1", 8, 8, 8);

        var availability = await f.Availability();

        Assert.Equal("B1", availability.CurrentLevel);
        Assert.Equal("B1", availability.LatestLevel);
        Assert.False(availability.LevelHolding);
    }

    [Fact]
    public async Task Availability_ANewestResultWithNoLevel_DoesNotChangeTheLevel()
    {
        var f = new Fixture();
        f.Result(daysAgo: 40, level: "B1", 8, 8, 8);
        f.Result(daysAgo: 1, level: null, 8, 8, 8);

        var availability = await f.Availability();

        Assert.Equal("B1", availability.CurrentLevel);
        Assert.Equal("B1", availability.LatestLevel);
        Assert.False(availability.LevelHolding);
    }

    [Theory]
    [InlineData(null, 23, 24, false)]  // too few answers and no level: nothing to write about
    [InlineData(null, 24, 24, true)]   // enough was answered even though no level held up
    [InlineData(null, 0, 24, false)]
    [InlineData("A1", 3, 24, true)]    // a level is evidence in itself
    public void Summary_NeedsALevelOrEnoughAnswers(string? level, int answered, int minimum, bool expected) =>
        Assert.Equal(expected, PlacementFeedbackPolicy.EnoughEvidence(level, answered, minimum));

    [Fact]
    public async Task Generate_ForAResultWithTooFewAnswers_NeverCallsTheProvider()
    {
        var f = new Fixture(); var attempt = f.Result(daysAgo: 0, level: null, 3, 2, 1); // 6 answered, minimum 24

        var view = await f.Generate(attempt.Id);

        Assert.Equal("Failed", view.Status);
        Assert.Equal("ADAPTIVE_NO_EVIDENCE", view.ErrorCode);
        f.Generator.Verify(g => g.GenerateAsync(It.IsAny<AdaptivePlacementResult>(), It.IsAny<IReadOnlyList<PlacementReviewItem>>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Read_ForAResultWithTooFewAnswers_SaysSoWithoutAskingForASummary()
    {
        var f = new Fixture(); var attempt = f.Result(daysAgo: 0, level: null, 3, 2, 1);

        var view = await f.Read(attempt.Id);

        Assert.Equal("Failed", view.Status);
        Assert.Equal("ADAPTIVE_NO_EVIDENCE", view.ErrorCode);
    }

    [Fact]
    public async Task Read_ForAResultWithEnoughAnswersButNoLevel_StillWaitsForASummary()
    {
        var f = new Fixture(); var attempt = f.Result(daysAgo: 0, level: null, 9, 8, 8); // 25 answered

        var view = await f.Read(attempt.Id);

        Assert.Equal("Pending", view.Status);
        Assert.Null(view.ErrorCode);
    }
}
