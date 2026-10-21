using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class GetCoursesQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithProgramIdFilter_ReturnsCoursesForProgram()
    {
        // Arrange
        var program1 = new Program { Id = 1, Name = "Program 1" };
        var program2 = new Program { Id = 2, Name = "Program 2" };

        var courseList = new List<Course>
        {
            new() { Id = 1, ProgramId = 1, Program = program1, Name = "Course 1A", Level = CourseLevel.Beginner, Classes = new List<Class>() },
            new() { Id = 2, ProgramId = 1, Program = program1, Name = "Course 1B", Level = CourseLevel.Elementary, Classes = new List<Class>() },
            new() { Id = 3, ProgramId = 2, Program = program2, Name = "Course 2A", Level = CourseLevel.Intermediate, Classes = new List<Class>() },
        };

        var coursesMock = courseList.BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new GetCoursesQueryHandler(_contextMock.Object, new FrozenClock());
        var query = new GetCoursesQuery(ProgramId: 1, PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Count);
        Assert.All(result.Items, item => Assert.Equal(1, item.ProgramId));
    }

    [Fact]
    public async Task Handle_WithLevelFilter_ReturnsCoursesForLevel()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Program 1" };
        var courseList = new List<Course>
        {
            new() { Id = 1, ProgramId = 1, Program = program, Name = "Course 1", Level = CourseLevel.Intermediate, Classes = new List<Class>() },
            new() { Id = 2, ProgramId = 1, Program = program, Name = "Course 2", Level = CourseLevel.Beginner, Classes = new List<Class>() },
        };

        var coursesMock = courseList.BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new GetCoursesQueryHandler(_contextMock.Object, new FrozenClock());
        var query = new GetCoursesQuery(Level: CourseLevel.Intermediate, PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(CourseLevel.Intermediate, result.Items[0].Level);
    }

    [Fact]
    public async Task Handle_WithOperationalData_ReturnsCourseReadinessSummary()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Program 1" };
        var courseList = new List<Course>
        {
            new()
            {
                Id = 1,
                ProgramId = program.Id,
                Program = program,
                Name = "Elementary",
                Level = CourseLevel.Elementary,
                Classes = new List<Class>
                {
                    new()
                    {
                        Id = 10,
                        Status = ClassStatus.InProgress,
                        Capacity = 20,
                        MentorId = null,
                        SchedulePattern = null,
                        Enrollments = new List<Enrollment>
                        {
                            new() { Id = 1, Status = EnrollmentStatus.Active },
                        },
                        Sessions = new List<Session>
                        {
                            new()
                            {
                                Id = 1,
                                Status = SessionStatus.Upcoming,
                                SessionDate = new DateOnly(2026, 10, 1),
                                StartTime = new TimeOnly(18, 30),
                            },
                            new() { Id = 2, Status = SessionStatus.Done },
                        },
                    },
                    new()
                    {
                        Id = 11,
                        Status = ClassStatus.Completed,
                        Capacity = 15,
                        MentorId = null,
                        SchedulePattern = null,
                    },
                    new()
                    {
                        Id = 12,
                        Status = ClassStatus.Archived,
                        Capacity = 10,
                        MentorId = null,
                        SchedulePattern = null,
                    },
                },
            },
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.Courses).Returns(courseList.BuildMockDbSet().Object);
        var handler = new GetCoursesQueryHandler(context.Object, new FrozenClock());

        // Act
        var result = await handler.Handle(
            new GetCoursesQuery(ProgramId: program.Id, PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        var course = Assert.Single(result.Items);
        Assert.Equal(45, course.TotalCapacity);
        Assert.Equal(1, course.ActiveEnrollmentsCount);
        Assert.Equal(2, course.SessionsCount);
        Assert.Equal(1, course.UpcomingSessionsCount);
        Assert.Equal(1, course.ClassesMissingMentorCount);
        // Individual dated sessions are a valid timetable even without a recurring template.
        Assert.Equal(0, course.ClassesMissingScheduleCount);
        Assert.Equal(1, course.OperationalClassesCount);
        Assert.Equal(new DateOnly(2026, 10, 1), course.NextSessionDate);
        Assert.Equal(new TimeOnly(18, 30), course.NextSessionStartTime);
    }
}
