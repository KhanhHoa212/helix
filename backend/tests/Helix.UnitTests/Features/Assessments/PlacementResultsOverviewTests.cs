using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

/// <summary>The overview and history show Adaptive Placement results only; the fixed-paper test is retired.</summary>
public class PlacementResultsOverviewTests
{
    private sealed class Fixture
    {
        public List<User> Students { get; } = [];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<ResultEstimate> Estimates { get; } = [];
        public List<Enrollment> Enrollments { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        public Fixture()
        {
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(Students).Object);
            Context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
            Context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(Estimates).Object);
            Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Context.SetupGet(c => c.AssessmentDeliveryConfigs).Returns(MockDbSetFactory.Create(new List<AssessmentDeliveryConfig>()).Object);
            Context.SetupGet(c => c.PlacementBlueprintVersions).Returns(MockDbSetFactory.Create(new List<PlacementBlueprintVersion>()).Object);
            Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        }
        public void Student(long id, UserStatus status = UserStatus.Active) => Students.Add(new User
        { Id = id, FullName = $"Student {id}", Email = $"student{id}@example.invalid", Role = UserRole.Student, Status = status });
        public AssessmentAttempt Attempt(long id, long studentId, AttemptStatus status, long program = 1)
        {
            var assessment = new Assessment { Id = program, ProgramId = program, Purpose = AssessmentPurpose.Placement, Title = $"Placement {program}" };
            var attempt = new AssessmentAttempt { Id = id, StudentId = studentId, AssessmentId = assessment.Id, Assessment = assessment,
                Status = status, CreatedAt = DateTimeOffset.Parse("2026-11-01T00:00:00Z").AddMinutes(id),
                StartedAt = DateTimeOffset.Parse("2026-11-01T00:00:00Z").AddMinutes(id) };
            Attempts.Add(attempt); return attempt;
        }
        public ResultEstimate Result(AssessmentAttempt attempt, decimal? earned = 6, decimal? max = 10, string? cefr = "B1",
            string status = "Provisional", string evidence = "{}")
        {
            var estimate = new ResultEstimate { Id = attempt.Id, AttemptId = attempt.Id, IsCurrent = true,
                MethodVersion = AdaptivePlacementPolicy.Algorithm, EstimationStatus = status, EstimatedCefr = cefr,
                EarnedPoints = earned, MaxPoints = max, EvidenceSummaryJson = evidence,
                CreatedAt = attempt.CreatedAt.AddSeconds(30) };
            Estimates.Add(estimate); return estimate;
        }
        public Task<PlacementOverviewResponse> Overview(GetPlacementOverviewQuery? query = null) =>
            new GetPlacementOverviewQueryHandler(Context.Object).Handle(query ?? new(), CancellationToken.None);
    }

    [Fact]
    public async Task Overview_WhenStudentRetries_PreservesLatestResultAndCountsStudentOnce()
    {
        var f = new Fixture(); f.Student(1);
        f.Result(f.Attempt(10, 1, AttemptStatus.Graded), 9, cefr: "B2");
        f.Result(f.Attempt(20, 1, AttemptStatus.Graded), 6);
        f.Attempt(30, 1, AttemptStatus.InProgress);
        var response = await f.Overview(new(HasResult: true));
        var row = Assert.Single(response.Items);
        Assert.Equal(20, row.AttemptId); Assert.True(row.HasResult);
        Assert.Equal(PlacementProgressStatus.InProgress, row.Status);
        Assert.Equal(6m, row.TotalScore); Assert.Equal(10m, row.MaxScore); Assert.Equal(60m, row.Percent);
        Assert.Equal("B1", row.EstimatedCefr);
        Assert.Equal(1, response.Summary.ResultCount); Assert.Equal(1, response.Summary.InProgressCount);
        // The retired fixed-paper results are never read.
        f.Context.VerifyGet(c => c.AssessmentResults, Times.Never);
    }

    [Fact]
    public async Task Overview_ALowerLatestResult_IsHeld_TheCurrentLevelStaysAndTheLatestIsStillShown()
    {
        var f = new Fixture(); f.Student(1); f.Student(2);
        f.Result(f.Attempt(10, 1, AttemptStatus.Graded), 9, cefr: "B2");
        f.Result(f.Attempt(20, 1, AttemptStatus.Graded), 6, cefr: "A2");
        f.Result(f.Attempt(30, 2, AttemptStatus.Graded), 9, cefr: "A2");
        f.Result(f.Attempt(40, 2, AttemptStatus.Graded), 9, cefr: "B1");

        var response = await f.Overview(new(HasResult: true));

        var held = response.Items.Single(i => i.StudentId == 1);
        Assert.Equal("A2", held.EstimatedCefr); // what the latest test alone said
        Assert.Equal("B2", held.CurrentCefr);   // what the shared rule keeps
        Assert.True(held.LevelHolding);
        var rising = response.Items.Single(i => i.StudentId == 2);
        Assert.Equal("B1", rising.CurrentCefr);
        Assert.False(rising.LevelHolding);
    }

    [Fact]
    public async Task Overview_TheCurrentLevelLooksAtEveryResultOfTheStudent_NotOnlyTheOnesInTheSelectedProgram()
    {
        var f = new Fixture(); f.Student(1);
        f.Result(f.Attempt(10, 1, AttemptStatus.Graded, program: 1), 9, cefr: "B2");
        f.Result(f.Attempt(20, 1, AttemptStatus.Graded, program: 2), 6, cefr: "A2");

        var response = await f.Overview(new(HasResult: true));

        var row = Assert.Single(response.Items);
        Assert.Equal("B2", row.CurrentCefr);
        Assert.True(row.LevelHolding);
    }

    [Fact]
    public async Task Overview_WhenFilteringStatus_KeepsScopeSummaryAndUsesFilteredPaginationCount()
    {
        var f = new Fixture(); f.Student(1); f.Student(2); f.Student(3);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded)); f.Attempt(2, 3, AttemptStatus.InProgress);
        var response = await f.Overview(new(Status: PlacementProgressStatus.NotStarted, PageSize: 1));
        Assert.Equal(2, Assert.Single(response.Items).StudentId);
        Assert.Equal(3, response.Summary.TotalStudents); Assert.Equal(1, response.Summary.ResultCount);
        Assert.Equal(1, response.Summary.InProgressCount);
        Assert.Equal(1, response.TotalCount); Assert.Equal(1, response.TotalPages);
    }

    [Fact]
    public async Task Overview_IgnoresCancelledTests_SoTheyNeitherHideAResultNorCountAsStarted()
    {
        var f = new Fixture(); f.Student(1); f.Student(2);
        f.Result(f.Attempt(10, 1, AttemptStatus.Graded), 9, cefr: "B2");
        f.Attempt(20, 1, AttemptStatus.Cancelled); // newer than the result
        f.Attempt(30, 2, AttemptStatus.Cancelled); // the only test student 2 ever started

        var response = await f.Overview();

        var withResult = response.Items.Single(i => i.StudentId == 1);
        Assert.Equal(PlacementProgressStatus.Completed, withResult.Status);
        Assert.Equal(10, withResult.AttemptId);
        var neverFinished = response.Items.Single(i => i.StudentId == 2);
        Assert.Equal(PlacementProgressStatus.NotStarted, neverFinished.Status);
        Assert.Null(neverFinished.AttemptId);
    }

    [Fact]
    public async Task Overview_WithTimedOutZeroScore_DistinguishesRealZeroFromNoScorableResult()
    {
        var f = new Fixture(); f.Student(1); f.Student(2); f.Student(3);
        f.Result(f.Attempt(1, 1, AttemptStatus.Expired), 0);
        f.Result(f.Attempt(2, 2, AttemptStatus.Graded), 0, 0);
        var response = await f.Overview(new(HasResult: true));
        var row = Assert.Single(response.Items);
        Assert.Equal(PlacementProgressStatus.Expired, row.Status);
        Assert.Equal(0m, row.Percent); Assert.Equal(1, response.Summary.ResultCount);
        var missing = await f.Overview(new(Search: "student2@", HasResult: true));
        Assert.Empty(missing.Items);
        Assert.Equal(0, missing.Summary.ResultCount);
    }

    [Fact]
    public async Task Overview_WithInsufficientEvidence_ShowsTheResultWithoutInventingAScore()
    {
        var f = new Fixture(); f.Student(1);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded), null, null, null, "InsufficientEvidence");
        var response = await f.Overview(new(HasResult: true));
        var row = Assert.Single(response.Items);
        Assert.True(row.HasResult); Assert.Null(row.Percent); Assert.Null(row.TotalScore); Assert.Null(row.EstimatedCefr);
        Assert.Equal("InsufficientEvidence", row.EstimationStatus);
    }

    [Fact]
    public async Task Overview_WithProgramAndInactiveUsers_UsesOnlyLatestResultInsideScope()
    {
        var f = new Fixture(); f.Student(1); f.Student(2, UserStatus.Inactive);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded, 1), 5);
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded, 2), 9);
        f.Result(f.Attempt(3, 2, AttemptStatus.Graded, 1), 10);
        var response = await f.Overview(new(ProgramId: 1, HasResult: true));
        var row = Assert.Single(response.Items);
        Assert.Equal(1, row.StudentId); Assert.Equal(1, row.AttemptId); Assert.Equal(50m, row.Percent);
        Assert.Equal(1, response.Summary.ResultCount);
    }

    [Fact]
    public async Task Overview_WithMultipleResults_CountsOneLatestResultPerStudentAndPages()
    {
        var f = new Fixture(); f.Student(1); f.Student(2);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded), 10);
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded), 8);
        f.Result(f.Attempt(3, 2, AttemptStatus.Graded), 2);
        var response = await f.Overview(new(HasResult: true, PageSize: 1));
        Assert.Single(response.Items); Assert.Equal(2, response.TotalCount); Assert.Equal(2, response.TotalPages);
        Assert.Equal(2, response.Summary.ResultCount);
    }

    [Fact]
    public async Task Overview_WithoutTheResultSchema_ListsProgressButNoResults()
    {
        var f = new Fixture(); f.Student(1); f.Student(2);
        f.Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(false);
        f.Attempt(1, 1, AttemptStatus.InProgress);
        var response = await f.Overview();
        Assert.Equal(2, response.Items.Count);
        Assert.All(response.Items, row => Assert.False(row.HasResult));
        Assert.Equal(0, response.Summary.ResultCount); Assert.Equal(1, response.Summary.InProgressCount);
        // Neither the missing result tables nor the retired fixed-paper results are queried.
        f.Context.VerifyGet(c => c.ResultEstimates, Times.Never);
        f.Context.VerifyGet(c => c.AssessmentResults, Times.Never);
    }

    [Theory]
    [InlineData(true, 1)]
    [InlineData(false, 0)]
    public async Task Overview_ReadsSkillEvidenceFromTheCurrentEstimate(bool validEvidence, int skillCount)
    {
        var f = new Fixture(); f.Student(1);
        var evidence = validEvidence
            ? AdaptivePlacementPolicy.Write(new AdaptivePlacementResult(1, 1, DateTimeOffset.UtcNow, "Completed", "StudentFinished",
                "Provisional", "B1", 6, 10, AdaptivePlacementPolicy.Algorithm,
                [new PlacementSkillEvidence(7, "Grammar", 4, 3, 4, "B1", [])]))
            : "broken-json";
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded), evidence: evidence);
        var row = Assert.Single((await f.Overview(new(HasResult: true))).Items);
        if (skillCount == 0) { Assert.Null(row.SkillScores); return; }
        using var skills = JsonDocument.Parse(row.SkillScores!);
        Assert.Equal(skillCount, skills.RootElement.EnumerateObject().Count());
        Assert.Equal(75m, skills.RootElement.GetProperty("7").GetProperty("percent").GetDecimal());
    }

    [Fact]
    public async Task History_ForAStudent_ReturnsOnlyThatStudentsAdaptiveResultsInTheProgram()
    {
        var f = new Fixture(); f.Student(1); f.Student(2);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded, 1), 5);
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded, 2), 9);
        f.Result(f.Attempt(3, 2, AttemptStatus.Graded, 1), 10);
        f.Students.Add(new User { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active });
        var actor = new Mock<ICurrentUserService>(); actor.SetupGet(a => a.IsAuthenticated).Returns(true); actor.SetupGet(a => a.UserId).Returns("99");

        var history = await new GetPlacementHistoryHandler(f.Context.Object, actor.Object)
            .Handle(new GetPlacementHistoryQuery(1, 1), CancellationToken.None);

        var item = Assert.Single(history.Items);
        Assert.Equal(1, item.AttemptId); Assert.Equal(5m, item.TotalScore); Assert.Equal(50m, item.Percent);
        Assert.Equal("B1", item.EstimatedCefr); Assert.Equal(1, history.TotalCount);
    }

    private static string Evidence(string reason, params int[] answeredPerSkill) =>
        AdaptivePlacementPolicy.Write(new AdaptivePlacementResult(1, 1, DateTimeOffset.UtcNow, "Completed", reason,
            "InsufficientEvidence", null, 3, 10, AdaptivePlacementPolicy.Algorithm,
            answeredPerSkill.Select((count, i) => new PlacementSkillEvidence(i + 1, $"Skill{i + 1}", count, 0, count, null, [])).ToArray()));

    private static Task<Helix.Application.Common.Responses.PagedResponse<PlacementHistoryRow>> History(Fixture f, long studentId)
    {
        f.Students.Add(new User { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active });
        var actor = new Mock<ICurrentUserService>(); actor.SetupGet(a => a.IsAuthenticated).Returns(true); actor.SetupGet(a => a.UserId).Returns("99");
        return new GetPlacementHistoryHandler(f.Context.Object, actor.Object).Handle(new GetPlacementHistoryQuery(studentId), CancellationToken.None);
    }

    [Fact]
    public async Task History_ReportsWhyEachAttemptEndedAndHowManyQuestionsWereAnswered()
    {
        var f = new Fixture(); f.Student(1);
        f.Result(f.Attempt(1, 1, AttemptStatus.Expired), 3, 10, null, "InsufficientEvidence", Evidence("TimeExpired", 5, 4, 3));
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded), 2, 6, null, "InsufficientEvidence", Evidence("StudentFinished", 3, 2, 1));
        f.Result(f.Attempt(3, 1, AttemptStatus.Graded), 30, 40, "B1", "Provisional", Evidence("StableEvidence", 10, 8, 8));

        var items = (await History(f, 1)).Items.ToDictionary(x => x.AttemptId);

        Assert.Equal(("TimeExpired", 12), (items[1].CompletionReason, items[1].AnsweredItems));
        Assert.Equal(("StudentFinished", 6), (items[2].CompletionReason, items[2].AnsweredItems));
        Assert.Equal(("StableEvidence", 26), (items[3].CompletionReason, items[3].AnsweredItems));
    }

    [Fact]
    public async Task History_ForATestThatAnsweredEnoughButReachedNoLevel_ReportsTheLevelItDidNotReach()
    {
        var f = new Fixture(); f.Student(1);
        var evidence = AdaptivePlacementPolicy.Write(new AdaptivePlacementResult(1, 1, DateTimeOffset.UtcNow, "Completed", "MaximumItems",
            "InsufficientEvidence", null, 9, 40, AdaptivePlacementPolicy.Algorithm,
            [new PlacementSkillEvidence(1, "Grammar", 40, 9, 40, null, [])], 0, "A1"));
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded), 9, 40, null, "InsufficientEvidence", evidence);
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded), 3, 10, null, "InsufficientEvidence", Evidence("StudentFinished", 5));

        var items = (await History(f, 1)).Items.ToDictionary(x => x.AttemptId);

        Assert.Equal("A1", items[1].NotReachedLevel);
        Assert.Null(items[2].NotReachedLevel);
    }

    [Theory]
    [InlineData("broken-json")]
    [InlineData("{}")]
    [InlineData("[]")]
    public async Task History_WhenEvidenceCannotBeRead_StillListsTheResultWithoutTheExtraFacts(string evidence)
    {
        var f = new Fixture(); f.Student(1);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded), 5, 10, "B1", "Provisional", evidence);

        var item = Assert.Single((await History(f, 1)).Items);

        Assert.Equal(50m, item.Percent); Assert.Equal("B1", item.EstimatedCefr);
        Assert.Null(item.CompletionReason); Assert.Null(item.AnsweredItems);
    }

    [Theory]
    [InlineData(null, null, null)]
    [InlineData("", null, null)]
    [InlineData("not json", null, null)]
    [InlineData("{}", null, null)]
    [InlineData("""{"completionReason":"MaximumItems"}""", "MaximumItems", null)]
    [InlineData("""{"completionReason":7,"skills":[]}""", null, null)]
    [InlineData("""{"skills":[{"count":4},{"skillCode":"x"},{"count":"9"},{"count":6}]}""", null, 10)]
    [InlineData("""{"completionReason":"TimeExpired","skills":[{"count":0}]}""", "TimeExpired", 0)]
    public void HistoryEvidence_Read_ExtractsOnlyWhatIsPresent(string? json, string? reason, int? answered)
    {
        var summary = PlacementHistoryEvidence.Read(json);

        Assert.Equal(reason, summary.CompletionReason);
        Assert.Equal(answered, summary.AnsweredItems);
        Assert.Null(summary.NotReachedLevel);
    }

    [Theory]
    [InlineData("""{"notReachedLevel":"A1"}""", "A1")]
    [InlineData("""{"notReachedLevel":null}""", null)]
    [InlineData("""{"notReachedLevel":1}""", null)]
    public void HistoryEvidence_Read_TakesTheNotReachedLevelOnlyWhenItIsText(string json, string? level) =>
        Assert.Equal(level, PlacementHistoryEvidence.Read(json).NotReachedLevel);
}
