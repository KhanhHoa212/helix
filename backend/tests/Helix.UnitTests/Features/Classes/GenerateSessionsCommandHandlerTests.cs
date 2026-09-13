using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class GenerateSessionsCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithValidPattern_GeneratesExpectedSessionsCount()
    {
        // Arrange: 2 weeks from Mon Sep 7, 2026 to Sun Sep 20, 2026
        // DaysOfWeek: Monday & Thursday -> 4 sessions total
        var targetClass = new Class { Id = 1, Name = "Class 1", MentorId = 50 };
        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var sessionsList = new List<Session>();
        var sessionsMock = sessionsList.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Sessions).Returns(sessionsMock.Object);
        _contextMock.Setup(c => c.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()))
            .Callback<IEnumerable<Session>>(s => sessionsList.AddRange(s));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(4);

        var handler = new GenerateSessionsCommandHandler(_contextMock.Object);
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7), // Monday
            new DateOnly(2026, 9, 20), // Sunday
            new List<DayOfWeek> { DayOfWeek.Monday, DayOfWeek.Thursday },
            new TimeOnly(19, 0),
            new TimeOnly(20, 30),
            "https://meet.google.com/abc-xyz",
            "Auto-generated sessions"
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(4, result.Count);
        Assert.All(sessionsList, s =>
        {
            Assert.Equal(1, s.ClassId);
            Assert.Equal(50, s.MentorId);
            Assert.Equal(new TimeOnly(19, 0), s.StartTime);
            Assert.Equal(new TimeOnly(20, 30), s.EndTime);
            Assert.Equal("https://meet.google.com/abc-xyz", s.MeetingLink);
        });

        _contextMock.Verify(c => c.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenClassHasNoMentor_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class { Id = 1, Name = "Class 1", MentorId = null };
        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new GenerateSessionsCommandHandler(_contextMock.Object);
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7),
            new DateOnly(2026, 9, 20),
            new List<DayOfWeek> { DayOfWeek.Monday },
            new TimeOnly(19, 0),
            new TimeOnly(20, 30)
        );

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("chưa có Mentor", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var classesMock = new List<Class>().BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new GenerateSessionsCommandHandler(_contextMock.Object);
        var command = new GenerateSessionsCommand(
            999,
            new DateOnly(2026, 9, 1),
            new DateOnly(2026, 9, 30),
            new List<DayOfWeek> { DayOfWeek.Monday },
            new TimeOnly(18, 0),
            new TimeOnly(19, 30)
        );

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WithDifferentTimesPerDay_GeneratesSessionsWithCorrectTimesPerDay()
    {
        // Arrange: 1 week from Mon Sep 7, 2026 to Sun Sep 13, 2026
        // Monday: 18:00 - 19:30, Thursday: 19:30 - 21:00
        var targetClass = new Class { Id = 1, Name = "Class Multi-Slot", MentorId = 50 };
        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var sessionsList = new List<Session>();
        var sessionsMock = sessionsList.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Sessions).Returns(sessionsMock.Object);
        _contextMock.Setup(c => c.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()))
            .Callback<IEnumerable<Session>>(s => sessionsList.AddRange(s));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(2);

        var handler = new GenerateSessionsCommandHandler(_contextMock.Object);
        var slots = new List<ClassScheduleSlotDto>
        {
            new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new(DayOfWeek.Thursday, new TimeOnly(19, 30), new TimeOnly(21, 0))
        };

        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7), // Monday
            new DateOnly(2026, 9, 13), // Sunday
            new List<DayOfWeek> { DayOfWeek.Monday, DayOfWeek.Thursday },
            Slots: slots
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(2, result.Count);

        var monSession = sessionsList.First(s => s.SessionDate == new DateOnly(2026, 9, 7));
        Assert.Equal(new TimeOnly(18, 0), monSession.StartTime);
        Assert.Equal(new TimeOnly(19, 30), monSession.EndTime);

        var thuSession = sessionsList.First(s => s.SessionDate == new DateOnly(2026, 9, 10));
        Assert.Equal(new TimeOnly(19, 30), thuSession.StartTime);
        Assert.Equal(new TimeOnly(21, 0), thuSession.EndTime);

        // Verify that targetClass ScheduleSlots were automatically synced
        Assert.NotNull(targetClass.ScheduleSlots);
        Assert.Equal(2, targetClass.ScheduleSlots.Count);
        Assert.Equal("T2 (18:00 - 19:30), T5 (19:30 - 21:00)", targetClass.SchedulePattern);
    }
}
