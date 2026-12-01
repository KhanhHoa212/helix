using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.CreateClass;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class CreateClassCommandHandlerTests
{
    public CreateClassCommandHandlerTests()
    {
        _contextMock.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
    }

    private readonly Mock<IApplicationDbContext> _contextMock = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();

    [Fact]
    public async Task Handle_WithValidCommand_CreatesAndReturnsClassDto()
    {
        // Arrange
        var course = new Course
        {
            Id = 1,
            Name = "English A1",
            ProgramId = 10,
            Program = new Program { Id = 10, Name = "Hope Program", StartDate = new(2026, 9, 1), EndDate = new(2026, 12, 31) },
            Status = CourseStatus.Active
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var usersMock = new List<User>().BuildMockDbSet();
        var classes = new List<Class>();
        var classesMock = classes.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(cl => classes.Add(cl));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new CreateClassCommandHandler(_contextMock.Object);
        var command = new CreateClassCommand(
            1,
            "Class A1 - Hope 1",
            25,
            new DateOnly(2026, 9, 15),
            new DateOnly(2026, 12, 15),
            "T2, T5 (19:00 - 20:30)",
            null
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.CourseId);
        Assert.Equal("English A1", result.CourseName);
        Assert.Equal("Class A1 - Hope 1", result.Name);
        Assert.Equal(25, result.Capacity);
        Assert.Equal(ClassStatus.Upcoming, result.Status);
        Assert.Null(result.MentorId);

        _contextMock.Verify(c => c.Classes.Add(It.IsAny<Class>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCourseDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var coursesMock = new List<Course>().BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new CreateClassCommandHandler(_contextMock.Object);
        var command = new CreateClassCommand(999, "Class Name");

        // Act & Assert (BR-07: Class must belong to a Course)
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenMentorIsNotMentorRole_ThrowsConflictException()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "English A1", Program = new Program { Id = 1, Name = "Program" } };
        var studentUser = new User
        {
            Id = 20,
            FullName = "Student User",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var usersMock = new List<User> { studentUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = new CreateClassCommandHandler(_contextMock.Object);
        var command = new CreateClassCommand(1, "Class Name", 30, null, null, null, MentorId: 20);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenMentorIsInactive_ThrowsConflictException()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "English A1", Program = new Program { Id = 1, Name = "Program" } };
        var inactiveMentor = new User
        {
            Id = 30,
            FullName = "Inactive Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Inactive
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var usersMock = new List<User> { inactiveMentor }.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = new CreateClassCommandHandler(_contextMock.Object);
        var command = new CreateClassCommand(1, "Class Name", 30, null, null, null, MentorId: 30);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenAuditScopeActive_EnrichesCreatedClassId()
    {
        // Arrange
        var course = new Course
        {
            Id = 1,
            Name = "English A1",
            ProgramId = 10,
            Program = new Program { Id = 10, Name = "Hope Program", StartDate = new(2026, 9, 1), EndDate = new(2026, 12, 31) },
            Status = CourseStatus.Active
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var usersMock = new List<User>().BuildMockDbSet();
        var classes = new List<Class>();
        var classesMock = classes.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(cl =>
            {
                cl.Id = 99;
                classes.Add(cl);
            });
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var auditScope = new Helix.Application.Common.Security.AuditScope
        {
            Current = new AuditLog { Action = "Class.Created" }
        };

        var handler = new CreateClassCommandHandler(_contextMock.Object, auditScope);
        var command = new CreateClassCommand(
            1,
            "Class 99",
            25,
            new DateOnly(2026, 9, 15),
            new DateOnly(2026, 12, 15)
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(99, result.Id);
        Assert.Equal("99", auditScope.Current.EntityId);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenMentorIdProvided_EnqueuesNotificationForMentorAndDispatchesRealtime()
    {
        // Arrange
        var course = new Course
        {
            Id = 1,
            Name = "English A1",
            ProgramId = 10,
            Program = new Program { Id = 10, Name = "Hope Program", StartDate = new(2026, 9, 1), EndDate = new(2026, 12, 31) },
            Status = CourseStatus.Active
        };

        var mentor = new User
        {
            Id = 55,
            FullName = "Mentor Test",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var usersMock = new List<User> { mentor }.BuildMockDbSet();
        var classes = new List<Class>();
        var classesMock = classes.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Classes.Add(It.IsAny<Class>()))
            .Callback<Class>(cl =>
            {
                cl.Id = 77;
                classes.Add(cl);
            });
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var publisherMock = new Mock<IAppNotificationPublisher>();
        var handler = new CreateClassCommandHandler(_contextMock.Object, publisherMock.Object);
        var command = new CreateClassCommand(
            1,
            "Class With Mentor",
            25,
            new DateOnly(2026, 9, 15),
            new DateOnly(2026, 12, 15),
            "T2, T5",
            MentorId: 55L
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(55, result.MentorId);
        publisherMock.Verify(p => p.Enqueue(
            55,
            NotificationType.MentorAssigned,
            It.Is<string>(t => t.Contains("Class With Mentor")),
            It.Is<string>(c => c.Contains("English A1")),
            "/mentor/classes/77"), Times.Once);
        publisherMock.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
