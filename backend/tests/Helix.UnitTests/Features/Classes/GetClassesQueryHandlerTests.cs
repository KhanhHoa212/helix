using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class GetClassesQueryHandlerTests
{
    [Theory]
    [InlineData(UserRole.Mentor, 2)]
    [InlineData(UserRole.Student, 2)]
    [InlineData(UserRole.Coordinator, 3)]
    public async Task Handle_SessionCount_ExcludesCancelledForTeachingAndRetainsCoordinatorHistory(UserRole role, int expected)
    {
        var actor = new User { Id = 99, Role = role, Status = UserStatus.Active };
        var group = new Class
        {
            Id = 10, Name = "Class A", MentorId = 99,
            Course = new Course { Program = new Program() },
            Enrollments = [new Enrollment { StudentId = 99, Status = EnrollmentStatus.Active }],
            Sessions = [new Session { Status = SessionStatus.Upcoming },
                new Session { Status = SessionStatus.Done }, new Session { Status = SessionStatus.Cancelled }]
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(new List<User> { actor }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns(new List<Class> { group }.BuildMockDbSet().Object);
        var current = new Mock<Helix.Application.Contracts.Services.ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("99");
        var handler = new GetClassesQueryHandler(context.Object, new FrozenClock(), current.Object);

        var result = await handler.Handle(new GetClassesQuery(), default);

        Assert.Equal(expected, Assert.Single(result.Items).SessionsCount);
        Assert.Equal(3, group.Sessions.Count);
    }

    [Fact]
    public async Task Handle_WithSetupFilter_ExcludesDraftAndHistoricalParentsAndPaginatesFullScope()
    {
        var course = new Course { Program = new Program { Status = ProgramStatus.Active } };
        var classes = Enumerable.Range(1, 12).Select(id => new Class
        {
            Id = id, Name = $"Class {id:D2}", Course = course, MentorId = null,
            Status = id == 12 ? ClassStatus.InProgress : ClassStatus.Upcoming
        }).ToList();
        classes.Add(new Class { Id = 20, Course = new() { Program = new() { Status = ProgramStatus.Draft } } });
        classes.Add(new Class { Id = 21, Course = new() { Program = new() { Status = ProgramStatus.Completed } } });
        classes.Add(new Class { Id = 22, Course = new() { Status = CourseStatus.Archived, Program = new() { Status = ProgramStatus.Active } } });
        classes.Add(new Class { Id = 23, Course = course, Status = ClassStatus.Completed });
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        var handler = new GetClassesQueryHandler(context.Object, new FrozenClock(), Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(context));

        var first = await handler.Handle(new(SetupIssue: ClassSetupIssueFilter.Mentor, PageSize: 10), CancellationToken.None);
        var second = await handler.Handle(new(SetupIssue: ClassSetupIssueFilter.Mentor, PageNumber: 2, PageSize: 10), CancellationToken.None);

        Assert.Equal(12, first.TotalCount);
        Assert.Equal(12, first.Items[0].Id);
        Assert.Equal(10, first.Items.Count);
        Assert.Equal(2, second.Items.Count);
        Assert.Equal(new long[] { 10, 11 }, second.Items.Select(c => c.Id));
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Validate_WithUnknownSetupFilter_RejectsRequest()
    {
        var result = await new GetClassesQueryValidator().ValidateAsync(new GetClassesQuery(SetupIssue: (ClassSetupIssueFilter)999));
        Assert.False(result.IsValid);
    }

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
        var handler = new GetClassesQueryHandler(context.Object, new FrozenClock(), Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(context));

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
