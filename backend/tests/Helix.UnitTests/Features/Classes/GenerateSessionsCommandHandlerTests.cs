using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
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

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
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

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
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

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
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

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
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

        // Generating dated sessions must not silently change the recurring schedule.
        Assert.Null(targetClass.ScheduleSlots);
        Assert.Null(targetClass.SchedulePattern);
    }

    [Fact]
    public async Task Handle_WhenRequestedRangeExceedsClassDeliveryPeriod_ThrowsConflictException()
    {
        var targetClass = new Class
        {
            Id = 1,
            Name = "Bounded class",
            MentorId = 50,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 11, 30)
        };
        _contextMock.Setup(context => context.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 11, 30),
            new DateOnly(2026, 12, 7),
            new List<DayOfWeek> { DayOfWeek.Monday },
            new TimeOnly(18, 0),
            new TimeOnly(19, 30));

        var exception = await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Contains("thời gian hoạt động", exception.Message);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenScheduleHasNoOccurrenceInRange_ThrowsConflictException()
    {
        var targetClass = new Class { Id = 1, Name = "Class 1", MentorId = 50 };
        _contextMock.Setup(context => context.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(context => context.Sessions)
            .Returns(new List<Session>().BuildMockDbSet().Object);

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 8),
            new DateOnly(2026, 9, 8),
            new List<DayOfWeek> { DayOfWeek.Monday },
            new TimeOnly(18, 0),
            new TimeOnly(19, 30));

        var exception = await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Contains("không tạo ra buổi học", exception.Message);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMentorHasOverlappingSession_ThrowsConflictException()
    {
        var targetClass = new Class { Id = 1, Name = "Class 1", MentorId = 50 };
        var existingSession = new Session
        {
            Id = 99,
            ClassId = 2,
            MentorId = 50,
            SessionDate = new DateOnly(2026, 9, 7),
            StartTime = new TimeOnly(18, 30),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming
        };
        _contextMock.Setup(context => context.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(context => context.Sessions)
            .Returns(new List<Session> { existingSession }.BuildMockDbSet().Object);

        AcademicTestData.Prepare(_contextMock);
        var handler = new GenerateSessionsCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7),
            new DateOnly(2026, 9, 7),
            new List<DayOfWeek> { DayOfWeek.Monday },
            new TimeOnly(18, 0),
            new TimeOnly(19, 30));

        var exception = await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Contains("overlapping session", exception.Message);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
