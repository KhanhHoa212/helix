using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Queries.GetCourseById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class GetCourseByIdQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithClassSessions_ReturnsOperationalClassSummaries()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Hope English" };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Elementary English",
            Level = CourseLevel.Elementary,
            Status = CourseStatus.Active
        };
        var mentor = new User { Id = 2, FullName = "Mentor A" };
        var classEntity = new Class
        {
            Id = 100,
            CourseId = course.Id,
            Course = course,
            Name = "ELE-01",
            Status = ClassStatus.InProgress,
            Capacity = 30,
            MentorId = mentor.Id,
            Mentor = mentor,
            Enrollments = new List<Enrollment>
            {
                new() { Id = 1, Status = EnrollmentStatus.Active },
                new() { Id = 2, Status = EnrollmentStatus.Dropped }
            },
            Sessions = new List<Session>
            {
                CreateSession(1, new DateOnly(2026, 9, 20), new TimeOnly(19, 0), SessionStatus.Upcoming),
                CreateSession(2, new DateOnly(2026, 9, 18), new TimeOnly(18, 0), SessionStatus.Upcoming),
                CreateSession(3, new DateOnly(2026, 9, 10), new TimeOnly(19, 0), SessionStatus.Done)
            }
        };
        course.Classes = new List<Class> { classEntity };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Courses)
            .Returns(new List<Course> { course }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Classes)
            .Returns(new List<Class> { classEntity }.BuildMockDbSet().Object);
        var handler = new GetCourseByIdQueryHandler(context.Object);

        // Act
        var result = await handler.Handle(new GetCourseByIdQuery(course.Id), CancellationToken.None);

        // Assert
        var summary = Assert.Single(result.Classes);
        Assert.Equal(1, summary.ActiveEnrollmentsCount);
        Assert.Equal(3, summary.SessionsCount);
        Assert.Equal(2, summary.UpcomingSessionsCount);
        Assert.Equal(new DateOnly(2026, 9, 18), summary.NextSessionDate);
        Assert.Equal(new TimeOnly(18, 0), summary.NextSessionStartTime);
    }

    private static Session CreateSession(
        long id,
        DateOnly date,
        TimeOnly start,
        SessionStatus status) => new()
        {
            Id = id,
            SessionDate = date,
            StartTime = start,
            EndTime = start.AddHours(1),
            Status = status
        };
}
