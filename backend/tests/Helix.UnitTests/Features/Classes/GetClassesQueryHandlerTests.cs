using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class GetClassesQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithOperationalData_ReturnsEnrollmentAndSessionSummary()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Hope English" };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Elementary"
        };
        var classes = new List<Class>
        {
            new()
            {
                Id = 100,
                CourseId = course.Id,
                Course = course,
                Name = "ELE-01",
                Capacity = 20,
                Enrollments = new List<Enrollment>
                {
                    new() { Id = 1, Status = EnrollmentStatus.Active },
                    new() { Id = 2, Status = EnrollmentStatus.Dropped },
                },
                Sessions = new List<Session>
                {
                    new()
                    {
                        Id = 1,
                        Status = SessionStatus.Upcoming,
                        SessionDate = new DateOnly(2026, 10, 2),
                        StartTime = new TimeOnly(19, 30),
                    },
                    new()
                    {
                        Id = 2,
                        Status = SessionStatus.Upcoming,
                        SessionDate = new DateOnly(2026, 9, 30),
                        StartTime = new TimeOnly(18, 0),
                    },
                    new() { Id = 3, Status = SessionStatus.Done },
                },
            },
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        var handler = new GetClassesQueryHandler(context.Object, new FrozenClock());

        // Act
        var result = await handler.Handle(
            new GetClassesQuery(CourseId: course.Id, PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        var classItem = Assert.Single(result.Items);
        Assert.Equal(1, classItem.ActiveEnrollmentsCount);
        Assert.Equal(3, classItem.SessionsCount);
        Assert.Equal(2, classItem.UpcomingSessionsCount);
        Assert.Equal(new DateOnly(2026, 9, 30), classItem.NextSessionDate);
        Assert.Equal(new TimeOnly(18, 0), classItem.NextSessionStartTime);
    }
}
