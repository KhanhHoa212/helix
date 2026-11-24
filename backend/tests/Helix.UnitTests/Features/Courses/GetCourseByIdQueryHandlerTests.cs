using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Queries.GetCourseById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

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
        var mentor = new User { Id = 2, FullName = "Mentor A", Role = UserRole.Mentor, Status = UserStatus.Active };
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
            ScheduleSlots = new List<ClassScheduleSlot>
            {
                new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
                new(DayOfWeek.Thursday, new TimeOnly(19, 0), new TimeOnly(20, 30))
            },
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
        var handler = new GetCourseByIdQueryHandler(context.Object, new FrozenClock(), TestActors.CurrentUser(UserRole.Coordinator).Object);

        // Act
        var result = await handler.Handle(new GetCourseByIdQuery(course.Id), CancellationToken.None);

        // Assert
        var summary = Assert.Single(result.Classes);
        Assert.Equal(1, summary.ActiveEnrollmentsCount);
        Assert.Equal(3, summary.SessionsCount);
        Assert.Equal(2, summary.UpcomingSessionsCount);
        Assert.Equal(new DateOnly(2026, 9, 18), summary.NextSessionDate);
        Assert.Equal(new TimeOnly(18, 0), summary.NextSessionStartTime);
        Assert.Equal(1, result.ClassesCount);
        Assert.Equal(30, result.TotalCapacity);
        Assert.Equal(1, result.ActiveEnrollmentsCount);
        Assert.Equal(1, result.OperationalClassesCount);
        Assert.Equal(1, result.AssignedMentorsCount);
        Assert.Equal(1, result.ScheduledClassesCount);
        Assert.Empty(result.ReadinessIssues);
        Assert.Collection(
            summary.ScheduleSlots!,
            monday =>
            {
                Assert.Equal(DayOfWeek.Monday, monday.DayOfWeek);
                Assert.Equal(new TimeOnly(18, 0), monday.StartTime);
                Assert.Equal(new TimeOnly(19, 30), monday.EndTime);
            },
            thursday =>
            {
                Assert.Equal(DayOfWeek.Thursday, thursday.DayOfWeek);
                Assert.Equal(new TimeOnly(19, 0), thursday.StartTime);
                Assert.Equal(new TimeOnly(20, 30), thursday.EndTime);
            });
    }

    [Fact]
    public async Task Handle_WithManyClasses_ReturnsBoundedPreviewAndFullCourseAggregates()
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
        var classes = Enumerable.Range(1, 6)
            .Select(index => new Class
            {
                Id = 100 + index,
                CourseId = course.Id,
                Course = course,
                Name = $"ELE-{index:00}",
                Capacity = 20,
                Status = index == 6 ? ClassStatus.Completed : ClassStatus.Upcoming,
                MentorId = index == 1 ? 20 : null,
                Mentor = index == 1 ? new User { Id = 20, Role = UserRole.Mentor, Status = UserStatus.Active } : null,
                SchedulePattern = index == 2 ? "Mon 18:00" : null
            })
            .ToList();
        course.Classes = classes;

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Courses)
            .Returns(new List<Course> { course }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Classes)
            .Returns(classes.BuildMockDbSet().Object);
        var handler = new GetCourseByIdQueryHandler(context.Object, new FrozenClock(), TestActors.CurrentUser(UserRole.Coordinator).Object);

        // Act
        var result = await handler.Handle(new GetCourseByIdQuery(course.Id), CancellationToken.None);

        // Assert
        Assert.Equal(6, result.ClassesCount);
        Assert.Equal(120, result.TotalCapacity);
        Assert.Equal(5, result.OperationalClassesCount);
        Assert.Equal(1, result.AssignedMentorsCount);
        Assert.Equal(1, result.ScheduledClassesCount);
        Assert.Equal(4, result.Classes.Count);
        Assert.Equal(4, result.ClassesMissingMentorCount);
        Assert.Equal(4, result.ClassesMissingScheduleCount);
        Assert.Equal(3, result.ReadinessIssues.Count);
        Assert.DoesNotContain(result.ReadinessIssues, issue => issue.ClassName == "ELE-06");
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Handle_WhenNonStaffAndProgramIsDraft_ThrowsNotFoundException(UserRole role)
    {
        // Arrange
        var handler = CreateHandler(ContextWithCourse(ProgramStatus.Draft), role);

        // Act
        var act = () => handler.Handle(new GetCourseByIdQuery(10), CancellationToken.None);

        // Assert
        await Assert.ThrowsAsync<NotFoundException>(act);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    public async Task Handle_WhenStaffAndProgramIsDraft_ReturnsCourse(UserRole role)
    {
        // Arrange
        var handler = CreateHandler(ContextWithCourse(ProgramStatus.Draft), role);

        // Act
        var result = await handler.Handle(new GetCourseByIdQuery(10), CancellationToken.None);

        // Assert
        Assert.Equal(10, result.Id);
        Assert.Equal(ProgramStatus.Draft, result.ProgramStatus);
    }

    [Theory]
    [InlineData(UserRole.Student, ProgramStatus.Active)]
    [InlineData(UserRole.Mentor, ProgramStatus.Completed)]
    [InlineData(UserRole.HopeSchoolRepresentative, ProgramStatus.Archived)]
    public async Task Handle_WhenNonStaffAndProgramIsNotDraft_ReturnsCourse(UserRole role, ProgramStatus programStatus)
    {
        // Arrange
        var handler = CreateHandler(ContextWithCourse(programStatus), role);

        // Act
        var result = await handler.Handle(new GetCourseByIdQuery(10), CancellationToken.None);

        // Assert
        Assert.Equal(10, result.Id);
        Assert.Equal(programStatus, result.ProgramStatus);
    }

    private static GetCourseByIdQueryHandler CreateHandler(Mock<IApplicationDbContext> context, UserRole role) =>
        new(context.Object, new FrozenClock(), TestActors.CurrentUser(role).Object);

    private static Mock<IApplicationDbContext> ContextWithCourse(ProgramStatus programStatus)
    {
        var program = new Program { Id = 1, Name = "Program", Status = programStatus };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Course",
            Level = CourseLevel.Beginner,
            Status = CourseStatus.Active,
            Classes = new List<Class>()
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Courses).Returns(new List<Course> { course }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        return context;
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
