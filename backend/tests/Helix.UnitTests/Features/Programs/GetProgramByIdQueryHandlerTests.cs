using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Queries.GetProgramById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class GetProgramByIdQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithAcademicChildren_ReturnsCrossLevelAggregates()
    {
        // Arrange
        var program = new Program
        {
            Id = 1,
            Name = "Hope English",
            Status = ProgramStatus.Active
        };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Elementary English",
            Level = CourseLevel.Elementary,
            Status = CourseStatus.Active
        };
        var firstClass = CreateClass(100, course, ClassStatus.InProgress);
        firstClass.SchedulePattern = "Mon 19:00-20:00";
        firstClass.Enrollments = new List<Enrollment>
        {
            new() { Id = 1, Status = EnrollmentStatus.Active },
            new() { Id = 2, Status = EnrollmentStatus.Dropped }
        };
        firstClass.Sessions = new List<Session>
        {
            CreateSession(1, SessionStatus.Upcoming),
            CreateSession(2, SessionStatus.Done)
        };
        var archivedClass = CreateClass(200, course, ClassStatus.Archived);
        archivedClass.MentorId = 20;
        archivedClass.SchedulePattern = "Wed 19:00-20:00";
        archivedClass.Enrollments = new List<Enrollment>
        {
            new() { Id = 3, Status = EnrollmentStatus.Active }
        };
        archivedClass.Sessions = new List<Session>
        {
            CreateSession(3, SessionStatus.Upcoming)
        };
        course.Classes = new List<Class> { firstClass, archivedClass };
        program.Courses = new List<Course> { course };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Programs)
            .Returns(new List<Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Courses)
            .Returns(new List<Course> { course }.BuildMockDbSet().Object);
        var handler = new GetProgramByIdQueryHandler(context.Object, new FrozenClock(), TestActors.CurrentUser(UserRole.Coordinator).Object);

        // Act
        var result = await handler.Handle(new GetProgramByIdQuery(program.Id), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.ClassesCount);
        Assert.Equal(2, result.ActiveEnrollmentsCount);
        Assert.Equal(3, result.SessionsCount);
        Assert.Equal(2, result.UpcomingSessionsCount);
        var courseSummary = Assert.Single(result.Courses);
        Assert.Equal(2, courseSummary.ClassesCount);
        Assert.Equal(2, courseSummary.ActiveEnrollmentsCount);
        Assert.Equal(3, courseSummary.SessionsCount);
        var readinessIssue = Assert.Single(result.ReadinessIssues);
        Assert.Equal(firstClass.Id, readinessIssue.ClassId);
        Assert.Equal(course.Id, readinessIssue.CourseId);
        Assert.True(readinessIssue.MissingMentor);
        Assert.False(readinessIssue.MissingSchedule);
    }

    [Fact]
    public async Task Handle_WhenProgramHasMoreThanFiveCourses_BoundsPreviewWithoutTruncatingTotals()
    {
        var program = new Program { Id = 1, Status = ProgramStatus.Active };
        var courses = Enumerable.Range(1, 7).Select(id => new Course
        { Id = id, ProgramId = 1, Program = program, Name = $"Course {id}" }).ToList();
        foreach (var course in courses)
            course.Classes.Add(new Class { Id = course.Id, CourseId = course.Id, Course = course, Capacity = 10 });
        program.Courses = courses;
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Courses).Returns(courses.BuildMockDbSet().Object);

        var result = await new GetProgramByIdQueryHandler(context.Object, new FrozenClock(), TestActors.CurrentUser(UserRole.Coordinator).Object).Handle(new(1), default);

        Assert.Equal(7, result.CoursesCount);
        Assert.Equal(7, result.ClassesCount);
        Assert.Equal(70, result.TotalCapacity);
        Assert.Equal(5, result.Courses.Count);
        Assert.Equal(3, result.ReadinessIssues.Count);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Handle_WhenNonStaffAndProgramIsDraft_ThrowsNotFoundException(UserRole role)
    {
        // Arrange
        var handler = CreateHandler(ContextWithProgram(ProgramStatus.Draft), role);

        // Act
        var act = () => handler.Handle(new GetProgramByIdQuery(1), CancellationToken.None);

        // Assert
        await Assert.ThrowsAsync<NotFoundException>(act);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    public async Task Handle_WhenStaffAndProgramIsDraft_ReturnsProgram(UserRole role)
    {
        // Arrange
        var handler = CreateHandler(ContextWithProgram(ProgramStatus.Draft), role);

        // Act
        var result = await handler.Handle(new GetProgramByIdQuery(1), CancellationToken.None);

        // Assert
        Assert.Equal(1, result.Id);
        Assert.Equal(ProgramStatus.Draft, result.Status);
    }

    [Theory]
    [InlineData(UserRole.Student, ProgramStatus.Active)]
    [InlineData(UserRole.Mentor, ProgramStatus.Completed)]
    [InlineData(UserRole.HopeSchoolRepresentative, ProgramStatus.Archived)]
    public async Task Handle_WhenNonStaffAndProgramIsNotDraft_ReturnsProgram(UserRole role, ProgramStatus status)
    {
        // Arrange
        var handler = CreateHandler(ContextWithProgram(status), role);

        // Act
        var result = await handler.Handle(new GetProgramByIdQuery(1), CancellationToken.None);

        // Assert
        Assert.Equal(1, result.Id);
        Assert.Equal(status, result.Status);
    }

    private static GetProgramByIdQueryHandler CreateHandler(Mock<IApplicationDbContext> context, UserRole role) =>
        new(context.Object, new FrozenClock(), TestActors.CurrentUser(role).Object);

    private static Mock<IApplicationDbContext> ContextWithProgram(ProgramStatus status)
    {
        var program = new Program { Id = 1, Name = "Program", Status = status, Courses = new List<Course>() };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Courses).Returns(new List<Course>().BuildMockDbSet().Object);
        return context;
    }

    private static Class CreateClass(long id, Course course, ClassStatus status) => new()
    {
        Id = id,
        CourseId = course.Id,
        Course = course,
        Name = $"Class {id}",
        Status = status
    };

    private static Session CreateSession(long id, SessionStatus status) => new()
    {
        Id = id,
        Status = status,
        SessionDate = new DateOnly(2026, 9, 15),
        StartTime = new TimeOnly(19, 0),
        EndTime = new TimeOnly(20, 0)
    };
}
