using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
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
        var targetClass = new Class { Id = 1, Name = "Class 1" };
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
        Assert.All(result, s =>
        {
            Assert.Equal(1, s.ClassId);
            Assert.Equal(new TimeOnly(19, 0), s.StartTime);
            Assert.Equal(new TimeOnly(20, 30), s.EndTime);
            Assert.Equal("https://meet.google.com/abc-xyz", s.MeetingLink);
        });

        _contextMock.Verify(c => c.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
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
}
