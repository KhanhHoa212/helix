using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.Queries.GetMissingSubmissions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Submissions;

public class GradingQueueTests
{
    [Fact]
    public async Task MissingRoster_UsesLatestAttemptAndOnlyActiveClassStudents()
    {
        var db = new Mock<IApplicationDbContext>();
        var users = new List<User> { new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Alice", Role = UserRole.Student }, new() { Id = 3, FullName = "Bob", Role = UserRole.Student },
            new() { Id = 4, FullName = "Charlie", Role = UserRole.Student }, new() { Id = 5, FullName = "Dropped", Role = UserRole.Student } };
        db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(users).Object);
        db.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { new() { Id = 10, ClassId = 20, Class = new() { Id = 20, MentorId = 1 } } }).Object);
        db.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> {
            new() { ClassId=20, StudentId=2 }, new() { ClassId=20, StudentId=3 }, new() { ClassId=20, StudentId=4 }, new() { ClassId=20, StudentId=5, Status=EnrollmentStatus.Dropped } }).Object);
        db.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> {
            new() { AssignmentId=10, StudentId=2, AttemptNumber=1, Status=SubmissionStatus.Submitted },
            new() { AssignmentId=10, StudentId=2, AttemptNumber=2, Status=SubmissionStatus.NotSubmitted },
            new() { AssignmentId=10, StudentId=3, AttemptNumber=1, Status=SubmissionStatus.Submitted } }).Object);
        var current = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1");
        var handler = new GetMissingSubmissionsQueryHandler(db.Object, current);
        var result = await handler.Handle(new(10), default);
        Assert.Equal(new long[] { 2, 4 }, result.Items.Select(s => s.StudentId));
        var searched = await handler.Handle(new(10, Search: "CHAR"), default);
        Assert.Equal(4, Assert.Single(searched.Items).StudentId);
        users[0].Role = UserRole.Student;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => handler.Handle(new(10), default));
    }
}
