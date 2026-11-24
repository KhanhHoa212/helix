using Helix.Application.Common.Exceptions;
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

        var handler = CreateHandler(_contextMock, UserRole.Coordinator);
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

        var handler = CreateHandler(_contextMock, UserRole.Coordinator);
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
        var handler = CreateHandler(context, UserRole.Coordinator);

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

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Handle_WhenNonStaff_NeverReturnsCoursesOfDraftPrograms(UserRole role)
    {
        // Arrange
        var active = new Program { Id = 1, Name = "Active program", Status = ProgramStatus.Active };
        var draft = new Program { Id = 2, Name = "Draft program", Status = ProgramStatus.Draft };
        var context = ContextWith(
            Course(1, active, CourseStatus.Active),
            Course(2, draft, CourseStatus.Active),
            Course(3, draft, CourseStatus.Archived));
        var handler = CreateHandler(context, role);

        // Act
        var unfiltered = await handler.Handle(new GetCoursesQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);
        var byDraftProgram = await handler.Handle(
            new GetCoursesQuery(ProgramId: draft.Id, PageNumber: 1, PageSize: 10),
            CancellationToken.None);
        var byDraftProgramAndStatus = await handler.Handle(
            new GetCoursesQuery(ProgramId: draft.Id, Status: CourseStatus.Archived, PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, Assert.Single(unfiltered.Items).Id);
        Assert.Equal(1, unfiltered.TotalCount);
        Assert.Empty(byDraftProgram.Items);
        Assert.Equal(0, byDraftProgram.TotalCount);
        Assert.Empty(byDraftProgramAndStatus.Items);
        Assert.Equal(0, byDraftProgramAndStatus.TotalCount);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Handle_WhenNonStaff_ReturnsNonDraftProgramsAndArchivedCoursesWithTheSameFiguresAsStaff(UserRole role)
    {
        // Arrange
        var active = new Program { Id = 1, Name = "Active program", Status = ProgramStatus.Active };
        var completed = new Program { Id = 2, Name = "Completed program", Status = ProgramStatus.Completed };
        var archivedProgram = new Program { Id = 3, Name = "Archived program", Status = ProgramStatus.Archived };
        var open = Course(1, active, CourseStatus.Active);
        open.Classes = OperationalClasses();
        var context = ContextWith(
            open,
            Course(2, active, CourseStatus.Archived),
            Course(3, completed, CourseStatus.Active),
            Course(4, archivedProgram, CourseStatus.Archived));

        // Act
        var staff = await CreateHandler(context, UserRole.Coordinator)
            .Handle(new GetCoursesQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);
        var result = await CreateHandler(context, role)
            .Handle(new GetCoursesQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);
        var archivedOnly = await CreateHandler(context, role)
            .Handle(new GetCoursesQuery(Status: CourseStatus.Archived, PageNumber: 1, PageSize: 10), CancellationToken.None);

        // Assert
        Assert.Equal(4, result.TotalCount);
        Assert.Equal(staff.Items, result.Items);
        var figures = result.Items.Single(item => item.Id == 1);
        Assert.Equal(30, figures.TotalCapacity);
        Assert.Equal(1, figures.ActiveEnrollmentsCount);
        Assert.Equal(1, figures.UpcomingSessionsCount);
        Assert.Equal(2, figures.ClassesMissingMentorCount);
        Assert.Equal(new DateOnly(2026, 10, 1), figures.NextSessionDate);
        Assert.Equal(new[] { 4L, 2L }, archivedOnly.Items.Select(item => item.Id).ToArray());
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    public async Task Handle_WhenAdminOrCoordinator_ReturnsCoursesOfDraftPrograms(UserRole role)
    {
        // Arrange
        var active = new Program { Id = 1, Name = "Active program", Status = ProgramStatus.Active };
        var draft = new Program { Id = 2, Name = "Draft program", Status = ProgramStatus.Draft };
        var open = Course(1, active, CourseStatus.Active);
        open.Classes = OperationalClasses();
        var context = ContextWith(
            open,
            Course(2, active, CourseStatus.Archived),
            Course(3, draft, CourseStatus.Active));
        var handler = CreateHandler(context, role);

        // Act
        var result = await handler.Handle(new GetCoursesQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);
        var draftOnly = await handler.Handle(
            new GetCoursesQuery(ProgramId: draft.Id, PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(3, result.TotalCount);
        Assert.Equal(3, Assert.Single(draftOnly.Items).Id);
        var figures = result.Items.Single(item => item.Id == 1);
        Assert.Equal(30, figures.TotalCapacity);
        Assert.Equal(2, figures.ClassesMissingMentorCount);
        Assert.Equal(2, figures.OperationalClassesCount);
    }

    private static GetCoursesQueryHandler CreateHandler(Mock<IApplicationDbContext> context, UserRole role) =>
        new(context.Object, new FrozenClock(), TestActors.CurrentUser(role).Object);

    private static Mock<IApplicationDbContext> ContextWith(params Course[] courses)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.Courses).Returns(courses.ToList().BuildMockDbSet().Object);
        return context;
    }

    private static Course Course(long id, Program program, CourseStatus status) => new()
    {
        Id = id,
        ProgramId = program.Id,
        Program = program,
        Name = $"Course {id}",
        Level = CourseLevel.Beginner,
        Status = status,
        Classes = new List<Class>(),
    };

    private static List<Class> OperationalClasses() => new()
    {
        new()
        {
            Id = 10,
            Status = ClassStatus.InProgress,
            Capacity = 20,
            MentorId = null,
            Enrollments = new List<Enrollment> { new() { Id = 1, Status = EnrollmentStatus.Active } },
            Sessions = new List<Session>
            {
                new()
                {
                    Id = 1,
                    Status = SessionStatus.Upcoming,
                    SessionDate = new DateOnly(2026, 10, 1),
                    StartTime = new TimeOnly(18, 30),
                },
            },
        },
        new() { Id = 11, Status = ClassStatus.Upcoming, Capacity = 10, MentorId = null },
    };
}
