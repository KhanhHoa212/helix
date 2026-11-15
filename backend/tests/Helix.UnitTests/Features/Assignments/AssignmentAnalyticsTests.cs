using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAnalytics;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class AssignmentAnalyticsTests
{
    [Fact]
    public async Task UsesLatestAttemptsAndCurrentGrades_IncludingFormerSubmitters()
    {
        var f = new Fixture();
        var result = await f.Handler.Handle(new(10), default);
        Assert.Equal(4, result.Participants);
        Assert.Equal(3, result.Submitted);
        Assert.Equal(1, result.Missing);
        Assert.Equal(1, result.PendingGrading);
        Assert.Equal(2, result.Returned);
        Assert.Equal(2, result.Scored);
        Assert.Equal(7m, result.AverageScore);
        Assert.Equal(6m, result.LowestScore);
        Assert.Equal(8m, result.HighestScore);
        Assert.Equal(2, result.Distribution.Sum(x => x.Count));
        Assert.Equal(1, result.Distribution.Single(x => x.FromPercent == 80).Count);
    }

    [Fact]
    public async Task NoScores_ReturnsNullInsteadOfFakeZero()
    {
        var f = new Fixture();
        f.Grades.Clear();
        var result = await f.Handler.Handle(new(10), default);
        Assert.Null(result.AverageScore);
        Assert.Null(result.LowestScore);
        Assert.Null(result.HighestScore);
        Assert.Equal(0, result.Scored);
    }

    [Fact]
    public async Task AnotherMentor_CannotReadStatistics()
    {
        var f = new Fixture();
        f.Assignment.Class.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(10), default));
    }

    private sealed class Fixture
    {
        public Assignment Assignment { get; } = new() { Id = 10, ClassId = 20, MaxScore = 10, Class = new() { MentorId = 1 } };
        public List<Grade> Grades { get; } = [new() { SubmissionId = 100, Score = 10, IsCurrent = true },
            new() { SubmissionId = 101, Score = 2, IsCurrent = false }, new() { SubmissionId = 101, Score = 8, IsCurrent = true },
            new() { SubmissionId = 103, Score = 6, IsCurrent = true }];
        public GetAssignmentAnalyticsQueryHandler Handler { get; }
        public Fixture()
        {
            var db = new Mock<IApplicationDbContext>();
            db.SetupGet(d => d.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { Assignment }).Object);
            db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active },
                new() { Id = 2, Role = UserRole.Student }, new() { Id = 3, Role = UserRole.Student }, new() { Id = 4, Role = UserRole.Student }, new() { Id = 5, Role = UserRole.Student } }).Object);
            db.SetupGet(d => d.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { new() { ClassId = 20, StudentId = 2 },
                new() { ClassId = 20, StudentId = 3 }, new() { ClassId = 20, StudentId = 4 }, new() { ClassId = 20, StudentId = 5, Status = EnrollmentStatus.Dropped } }).Object);
            db.SetupGet(d => d.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { new() { Id = 100, AssignmentId = 10, StudentId = 2, AttemptNumber = 1, Status = SubmissionStatus.Returned },
                new() { Id = 101, AssignmentId = 10, StudentId = 2, AttemptNumber = 2, Status = SubmissionStatus.Returned },
                new() { Id = 102, AssignmentId = 10, StudentId = 3, AttemptNumber = 1, Status = SubmissionStatus.Submitted },
                new() { Id = 103, AssignmentId = 10, StudentId = 5, AttemptNumber = 1, Status = SubmissionStatus.Returned } }).Object);
            db.SetupGet(d => d.Grades).Returns(MockDbSetFactory.Create(Grades).Object);
            Handler = new(db.Object, Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1"));
        }
    }
}
