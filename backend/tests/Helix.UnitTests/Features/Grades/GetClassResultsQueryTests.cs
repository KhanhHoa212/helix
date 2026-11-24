using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.Grades.Queries.GetClassResults;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Grades;

public class GetClassResultsQueryTests
{
    // 17:00 in Vietnam.
    private static readonly DateTime Now = new(2026, 11, 23, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public async Task Handle_MapsLatestAttemptGradeAndMissingWork()
    {
        var result = await new Fixture().Handle();

        Assert.Equal(new long[] { 101, 102 }, result.Assignments.Select(a => a.Id));
        var an = result.Students.Single(s => s.StudentId == 30);
        Assert.Equal("Returned", an.Cells[0].Status);
        Assert.Equal(9m, an.Cells[0].Score);
        Assert.Equal(201L, an.Cells[0].SubmissionId);
        Assert.Equal("Open", an.Cells[1].Status);
        Assert.Equal(90m, an.AveragePercent);
        var binh = result.Students.Single(s => s.StudentId == 31);
        Assert.Equal("Missing", binh.Cells[0].Status);
        Assert.Equal(1, binh.MissingCount);
        Assert.Contains("MissingWork", binh.Flags);
        Assert.DoesNotContain(result.Students, s => s.StudentId == 32);
    }

    [Fact]
    public async Task Handle_WithoutCoursePolicy_UsesTwentyPercentOfScheduledSessions()
    {
        var result = await new Fixture().Handle();

        Assert.Equal("TwentyPercent", result.AbsenceRule);
        Assert.Equal(2, result.AllowedAbsences);
        Assert.Equal(10, result.TotalSessions);
        var binh = result.Students.Single(s => s.StudentId == 31);
        Assert.Equal(3, binh.Attendance.Absent);
        Assert.Equal("HighAbsence", binh.Flags[0]);
    }

    [Fact]
    public async Task Handle_WithCoursePolicy_UsesTheCourseLimit()
    {
        var result = await new Fixture(maxAbsences: 3).Handle();

        Assert.Equal("Course", result.AbsenceRule);
        var binh = result.Students.Single(s => s.StudentId == 31);
        Assert.Contains("NearAbsenceLimit", binh.Flags);
        Assert.DoesNotContain("HighAbsence", binh.Flags);
    }

    [Fact]
    public async Task Handle_LowAverage_IsFlagged()
    {
        var an = (await new Fixture(firstScore: 4m).Handle()).Students.Single(s => s.StudentId == 30);

        Assert.Equal(40m, an.AveragePercent);
        Assert.Contains("LowScore", an.Flags);
    }

    [Fact]
    public async Task Handle_MentorOfAnotherClass_IsDenied()
    {
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new Fixture(actorId: 3).Handle());
    }

    [Fact]
    public async Task Handle_IncludesStudentCurrentLevelAndHoldingState()
    {
        var result = await new Fixture(includePlacement: true).Handle();

        var an = result.Students.Single(s => s.StudentId == 30);
        Assert.Equal("B1", an.CurrentLevel);
        Assert.Equal("A2", an.LatestLevel);
        Assert.True(an.LevelHolding);

        var binh = result.Students.Single(s => s.StudentId == 31);
        Assert.Null(binh.CurrentLevel);
        Assert.Null(binh.LatestLevel);
        Assert.False(binh.LevelHolding);
    }

    private sealed class Fixture
    {
        private readonly GetClassResultsQueryHandler _handler;

        public Fixture(int? maxAbsences = null, decimal firstScore = 9m, long actorId = 2, bool includePlacement = false)
        {
            var users = new List<User>
            {
                new() { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active },
                new() { Id = 3, Role = UserRole.Mentor, Status = UserStatus.Active },
            };
            var cls = new Class { Id = 10, Name = "A1", CourseId = 5, MentorId = 2 };
            var enrolled = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);
            var enrollments = new List<Enrollment>
            {
                new() { ClassId = 10, StudentId = 30, Student = new User { Id = 30, FullName = "An" }, Status = EnrollmentStatus.Active, EnrolledAt = enrolled },
                new() { ClassId = 10, StudentId = 31, Student = new User { Id = 31, FullName = "Binh" }, Status = EnrollmentStatus.Active, EnrolledAt = enrolled },
                new() { ClassId = 10, StudentId = 32, Student = new User { Id = 32, FullName = "Dropped" }, Status = EnrollmentStatus.Dropped, EnrolledAt = enrolled },
            };
            var assignments = new List<Assignment>
            {
                new() { Id = 101, ClassId = 10, Title = "Past", Deadline = new DateTimeOffset(2026, 11, 20, 0, 0, 0, TimeSpan.Zero), MaxScore = 10, Status = AssignmentStatus.Published },
                new() { Id = 102, ClassId = 10, Title = "Future", Deadline = new DateTimeOffset(2026, 11, 30, 0, 0, 0, TimeSpan.Zero), MaxScore = 10, Status = AssignmentStatus.Published },
                new() { Id = 103, ClassId = 10, Title = "Draft", Deadline = new DateTimeOffset(2026, 11, 30, 0, 0, 0, TimeSpan.Zero), MaxScore = 10, Status = AssignmentStatus.Draft },
            };
            var submissions = new List<Submission>
            {
                new() { Id = 200, AssignmentId = 101, StudentId = 30, AttemptNumber = 1, Status = SubmissionStatus.Graded,
                    Grades = new List<Grade> { new() { Score = 5, IsCurrent = true } } },
                new() { Id = 201, AssignmentId = 101, StudentId = 30, AttemptNumber = 2, Status = SubmissionStatus.Returned,
                    Grades = new List<Grade> { new() { Score = 2, IsCurrent = false }, new() { Score = firstScore, IsCurrent = true } } },
            };
            var sessions = Enumerable.Range(1, 10).Select(i => new Session
            {
                Id = i, ClassId = 10, SessionDate = new DateOnly(2026, 11, i), StartTime = new TimeOnly(7, 0), Status = SessionStatus.Upcoming
            }).Append(new Session
            {
                Id = 99, ClassId = 10, SessionDate = new DateOnly(2026, 11, 2), StartTime = new TimeOnly(7, 0), Status = SessionStatus.Cancelled
            }).ToList();
            var records = new List<AttendanceRecord>
            {
                new() { SessionId = 1, StudentId = 31, Status = AttendanceStatus.Absent },
                new() { SessionId = 2, StudentId = 31, Status = AttendanceStatus.Absent },
                new() { SessionId = 3, StudentId = 31, Status = AttendanceStatus.Absent },
                new() { SessionId = 1, StudentId = 30, Status = AttendanceStatus.Present },
            };
            var policies = maxAbsences is int max
                ? new List<CourseAttendancePolicy> { new() { CourseId = 5, MaxAbsences = max } }
                : new List<CourseAttendancePolicy>();
            var context = new Mock<IApplicationDbContext>();
            context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(users).Object);
            context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(new List<Class> { cls }).Object);
            context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
            context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);
            context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(submissions).Object);
            context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
            context.SetupGet(c => c.AttendanceRecords).Returns(MockDbSetFactory.Create(records).Object);
            context.SetupGet(c => c.CourseAttendancePolicies).Returns(MockDbSetFactory.Create(policies).Object);
            if (includePlacement)
            {
                var attempts = new List<AssessmentAttempt>
                {
                    new() { Id = 501, StudentId = 30, Status = AttemptStatus.Graded },
                    new() { Id = 502, StudentId = 30, Status = AttemptStatus.Graded },
                };
                var estimates = new List<ResultEstimate>
                {
                    new()
                    {
                        Id = 601, AttemptId = 501, IsCurrent = true, EstimatedCefr = "B1",
                        MethodVersion = AdaptivePlacementPolicy.AlgorithmV3,
                        CreatedAt = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero)
                    },
                    new()
                    {
                        Id = 602, AttemptId = 502, IsCurrent = true, EstimatedCefr = "A2",
                        MethodVersion = AdaptivePlacementPolicy.AlgorithmV3,
                        CreatedAt = new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero)
                    },
                };
                context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
                context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(attempts).Object);
                context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(estimates).Object);
            }
            var user = new Mock<ICurrentUserService>();
            user.SetupGet(u => u.IsAuthenticated).Returns(true);
            user.SetupGet(u => u.UserId).Returns(actorId.ToString());
            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(Now);
            _handler = new GetClassResultsQueryHandler(context.Object, user.Object, clock.Object);
        }

        public Task<ClassResultsDto> Handle() => _handler.Handle(new GetClassResultsQuery(10), CancellationToken.None);
    }
}
