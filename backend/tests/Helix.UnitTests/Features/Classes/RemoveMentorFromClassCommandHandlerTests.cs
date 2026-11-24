using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.RemoveMentor;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class RemoveMentorFromClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenClassIsUpcomingWithoutSessions_RemovesMentorSuccessfully()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class 10",
            Status = ClassStatus.Upcoming,
            MentorId = 50,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var handler = new RemoveMentorFromClassCommandHandler(_contextMock.Object);
        var command = new RemoveMentorFromClassCommand(10);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Null(result.MentorId);
        Assert.Null(targetClass.MentorId);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenClassIsInProgress_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 10,
            Status = ClassStatus.InProgress,
            MentorId = 50,
            Course = new Course { Program = new Program() }
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new RemoveMentorFromClassCommandHandler(_contextMock.Object);
        var command = new RemoveMentorFromClassCommand(10);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("đang giảng dạy", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenClassIsCompleted_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 10,
            Status = ClassStatus.Completed,
            MentorId = 50,
            Course = new Course { Program = new Program() }
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new RemoveMentorFromClassCommandHandler(_contextMock.Object);
        var command = new RemoveMentorFromClassCommand(10);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("hoàn thành", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenClassIsArchived_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 10,
            Status = ClassStatus.Archived,
            MentorId = 50,
            Course = new Course { Program = new Program() }
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new RemoveMentorFromClassCommandHandler(_contextMock.Object);
        var command = new RemoveMentorFromClassCommand(10);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("lưu trữ", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenClassHasActiveSessions_ThrowsConflictException()
    {
        // Arrange
        var session = new Session { Id = 1, Status = SessionStatus.Upcoming };
        var targetClass = new Class
        {
            Id = 10,
            Status = ClassStatus.Upcoming,
            MentorId = 50,
            Course = new Course { Program = new Program() },
            Sessions = new List<Session> { session }
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new RemoveMentorFromClassCommandHandler(_contextMock.Object);
        var command = new RemoveMentorFromClassCommand(10);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("đã có buổi học", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenMentorRemoved_EnqueuesNotificationForOldMentorAndDispatchesRealtime()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 10,
            Name = "Class 10",
            Status = ClassStatus.Upcoming,
            MentorId = 60,
            Course = new Course { Name = "Course 10", Program = new Program() },
            Sessions = new List<Session>(),
            Enrollments = new List<Enrollment>()
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var publisherMock = new Mock<IAppNotificationPublisher>();
        var handler = new RemoveMentorFromClassCommandHandler(_contextMock.Object, publisherMock.Object);
        var command = new RemoveMentorFromClassCommand(10);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Null(result.MentorId);
        publisherMock.Verify(p => p.Enqueue(
            60,
            NotificationType.MentorAssigned,
            It.Is<string>(t => t.Contains("Class 10")),
            It.Is<string>(c => c.Contains("không còn phụ trách")),
            "/mentor/classes"), Times.Once);
        publisherMock.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
