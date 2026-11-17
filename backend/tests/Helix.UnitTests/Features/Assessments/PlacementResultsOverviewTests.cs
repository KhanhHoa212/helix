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
}
