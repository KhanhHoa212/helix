using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;
using Helix.Application.Features.Assessments.Queries.GetStudentLatestResult;
using Helix.Application.Features.Assessments.Queries.GetStudentPlacementHistory;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class PlacementResultsOverviewTests
{
    private sealed class Fixture
    {
        public List<User> Students { get; } = [];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<AssessmentResult> Results { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        public Fixture()
        {
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(Students).Object);
            Context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
            Context.SetupGet(c => c.AssessmentResults).Returns(MockDbSetFactory.Create(Results).Object);
            Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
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
        public AssessmentResult Result(AssessmentAttempt attempt, decimal score = 6, decimal max = 10)
        {
            var result = new AssessmentResult { Id = attempt.Id, AttemptId = attempt.Id, StudentId = attempt.StudentId,
                AssessmentId = attempt.AssessmentId, Assessment = attempt.Assessment, Attempt = attempt,
                TotalScore = score, MaxScore = max, Percent = max > 0 ? score / max * 100 : 0,
                CefrLevel = CefrLevel.B1, SuggestedLevel = CourseLevel.Elementary, UsedForMatching = true,
                CreatedAt = attempt.CreatedAt.AddSeconds(30), SkillScores = "{\"1\":{\"Earned\":6,\"Max\":10,\"Percent\":60}}" };
            Results.Add(result); return result;
        }
        public Task<PlacementOverviewResponse> Overview(GetPlacementOverviewQuery? query = null) =>
            new GetPlacementOverviewQueryHandler(Context.Object).Handle(query ?? new(), CancellationToken.None);
    }

    [Fact]
    public async Task Overview_WhenStudentRetries_PreservesLatestScoredAttemptAndCountsStudentOnce()
    {
        var f = new Fixture(); f.Student(1);
        f.Result(f.Attempt(10, 1, AttemptStatus.Graded), 9);
        f.Result(f.Attempt(20, 1, AttemptStatus.Graded), 6);
        f.Attempt(30, 1, AttemptStatus.InProgress);
        var response = await f.Overview(new(HasResult: true));
        var row = Assert.Single(response.Items);
        Assert.Equal(20, row.AttemptId); Assert.True(row.HasResult);
        Assert.Equal(PlacementProgressStatus.InProgress, row.Status);
        Assert.Equal(6m, row.TotalScore); Assert.Equal(10m, row.MaxScore);
        Assert.Equal(60m, response.Summary.AveragePercent);
        Assert.Equal(1, response.Summary.ResultCount); Assert.Equal(1, response.Summary.InProgressCount);
    }

    [Fact]
    public async Task Overview_WhenFilteringStatus_KeepsScopeSummaryAndUsesFilteredPaginationCount()
    {
        var f = new Fixture(); f.Student(1); f.Student(2); f.Student(3);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded)); f.Attempt(2, 3, AttemptStatus.InProgress);
        var response = await f.Overview(new(Status: PlacementProgressStatus.NotStarted, PageSize: 1));
        Assert.Equal(2, Assert.Single(response.Items).StudentId);
        Assert.Equal(3, response.Summary.TotalStudents); Assert.Equal(1, response.Summary.ResultCount);
        Assert.Equal(1, response.Summary.InProgressCount); Assert.Equal(60m, response.Summary.AveragePercent);
        Assert.Equal(1, response.TotalCount); Assert.Equal(1, response.TotalPages);
    }

    [Fact]
    public async Task Overview_WithTimedOutZeroScore_DistinguishesRealZeroFromNoScorableResult()
    {
        var f = new Fixture(); f.Student(1); f.Student(2); f.Student(3);
        f.Result(f.Attempt(1, 1, AttemptStatus.Expired), 0);
        f.Result(f.Attempt(2, 2, AttemptStatus.Graded), 0, 0);
        var response = await f.Overview(new(HasResult: true));
        Assert.Equal(PlacementProgressStatus.Expired, Assert.Single(response.Items).Status);
        Assert.Equal(0m, response.Summary.AveragePercent); Assert.Equal(1, response.Summary.ResultCount);
        var missing = await f.Overview(new(Search: "student2@", HasResult: true));
        Assert.Empty(missing.Items); Assert.Null(missing.Summary.AveragePercent);
        Assert.Equal(0, missing.Summary.ResultCount);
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
        Assert.Equal(50m, response.Summary.AveragePercent);
        var history = await new GetStudentPlacementHistoryQueryHandler(f.Context.Object).Handle(new(1, 1), CancellationToken.None);
        Assert.Equal(row.AttemptId, Assert.Single(history).AttemptId);
    }

    [Fact]
    public async Task Overview_WithMultipleResults_AveragesOneLatestResultPerStudent()
    {
        var f = new Fixture(); f.Student(1); f.Student(2);
        f.Result(f.Attempt(1, 1, AttemptStatus.Graded), 10);
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded), 8);
        f.Result(f.Attempt(3, 2, AttemptStatus.Graded), 2);
        var response = await f.Overview(new(HasResult: true, PageSize: 1));
        Assert.Single(response.Items); Assert.Equal(2, response.TotalCount); Assert.Equal(2, response.TotalPages);
        Assert.Equal(50m, response.Summary.AveragePercent); Assert.Equal(2, response.Summary.ResultCount);
    }

    [Theory]
    [InlineData("{\"1\":{\"Earned\":6,\"Max\":10,\"Percent\":60}}", 1)]
    [InlineData("{\"1\":{\"earned\":6,\"max\":10,\"percent\":60}}", 1)]
    [InlineData("broken-json", 0)]
    public async Task Detail_WithPinnedAttempt_UsesSameResultAndReadsBothJsonConventions(string json, int skillCount)
    {
        var f = new Fixture(); f.Student(1);
        var result = f.Result(f.Attempt(1, 1, AttemptStatus.Graded)); result.SkillScores = json;
        f.Result(f.Attempt(2, 1, AttemptStatus.Graded), 9);
        f.Students.Add(new User { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active });
        var actor = new Mock<ICurrentUserService>(); actor.SetupGet(a => a.IsAuthenticated).Returns(true); actor.SetupGet(a => a.UserId).Returns("99");
        var detail = await new GetStudentLatestResultQueryHandler(f.Context.Object, actor.Object).Handle(new(1, 1), CancellationToken.None);
        Assert.NotNull(detail); Assert.Equal(1, detail.AttemptId); Assert.Equal(60m, detail.Percent);
        Assert.Equal(skillCount, detail.SkillScores.Count);
    }
}
