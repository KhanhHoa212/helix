using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Queries.GetClassLookup;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class GetClassLookupQueryHandlerTests
{
    [Fact]
    public async Task Handle_ReturnsOnlyOpenOrUpcomingClassesThatHaveNotEnded()
    {
        // Arrange
        var course = new Course
        {
            Id = 10,
            ProgramId = 1,
            Name = "Elementary English",
            Status = CourseStatus.Active
        };
        var program = new Program
        {
            Id = 1,
            Name = "Hope English",
            Status = ProgramStatus.Active,
            Courses = new List<Course> { course }
        };
        course.Program = program;

        var endsToday = CreateClass(
            100, "A Ends Today", ClassStatus.Upcoming, new DateOnly(2026, 9, 17));
        endsToday.Capacity = 20;
        endsToday.Enrollments = new List<Enrollment>
        {
            new() { StudentId = 1, Status = EnrollmentStatus.Active },
            new() { StudentId = 2, Status = EnrollmentStatus.Active },
            new() { StudentId = 3, Status = EnrollmentStatus.Dropped }
        };

        var openEnded = CreateClass(101, "B Open Ended", ClassStatus.InProgress, null);
        var endedYesterday = CreateClass(
            102, "C Ended Yesterday", ClassStatus.Upcoming, new DateOnly(2026, 9, 16));
        var completed = CreateClass(
            103, "D Completed", ClassStatus.Completed, new DateOnly(2026, 12, 31));
        var archived = CreateClass(
            104, "E Archived", ClassStatus.Archived, new DateOnly(2026, 12, 31));
        course.Classes = new List<Class>
        {
            endsToday, openEnded, endedYesterday, completed, archived
        };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Programs)
            .Returns(new List<Program> { program }.BuildMockDbSet().Object);
        var handler = new GetClassLookupQueryHandler(
            context.Object,
            ClassReadTestActor.Configure(context),
            new FrozenClock());

        // Act
        var result = await handler.Handle(new GetClassLookupQuery(), CancellationToken.None);

        // Assert
        var programResult = Assert.Single(result);
        var courseResult = Assert.Single(programResult.Courses);
        Assert.Equal(ProgramStatus.Active, programResult.Status);
        Assert.Equal(new long[] { 100, 101 }, courseResult.Classes.Select(item => item.Id));
        Assert.Equal("CLS-100", courseResult.Classes[0].Code);
        Assert.Equal(2, courseResult.Classes[0].EnrolledCount);
        Assert.Equal(20, courseResult.Classes[0].Capacity);
        Assert.Equal(new DateOnly(2026, 9, 17), courseResult.Classes[0].EndDate);
        Assert.Null(courseResult.Classes[1].EndDate);
    }

    [Fact]
    public async Task Handle_WhenActorIsNotAdminOrCoordinator_ThrowsForbiddenAccessException()
    {
        // Arrange
        var context = new Mock<IApplicationDbContext>();
        var handler = new GetClassLookupQueryHandler(
            context.Object,
            ClassReadTestActor.Configure(context, UserRole.Mentor),
            new FrozenClock());

        // Act & Assert
        var exception = await Assert.ThrowsAsync<ForbiddenAccessException>(
            () => handler.Handle(new GetClassLookupQuery(), CancellationToken.None));
        Assert.Equal("CLASS_LOOKUP_FORBIDDEN", exception.Code);
    }

    private static Class CreateClass(
        long id,
        string name,
        ClassStatus status,
        DateOnly? endDate) => new()
    {
        Id = id,
        CourseId = 10,
        Name = name,
        Capacity = 30,
        Status = status,
        StartDate = new DateOnly(2026, 9, 1),
        EndDate = endDate,
        Enrollments = new List<Enrollment>()
    };
}
