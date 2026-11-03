using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class StartAiPracticeSessionCommandHandlerTests
{
    private const long StudentId = 10;

    [Fact]
    public async Task Handle_ActiveSessionExistsAndForceNewFalse_ResumesExistingSessionWithTurns()
    {
        // Arrange
        var existingSession = new AiPracticeSession
        {
            Id = 100,
            StudentId = StudentId,
            ScenarioId = "everyday-intro",
            ScenarioTitle = "Daily Life & School Chat",
            AiRole = "Friendly Classmate",
            CefrLevel = "A2",
            TargetSkillName = "Speaking & Listening",
            Status = "Active",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10),
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
            Turns = new List<AiPracticeTurn>
            {
                new()
                {
                    Id = 1,
                    SessionId = 100,
                    Role = "assistant",
                    Content = "Hello! How was your week?",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10)
                },
                new()
                {
                    Id = 2,
                    SessionId = 100,
                    Role = "user",
                    Content = "It was great, thank you!",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-8)
                }
            }
        };

        var (handler, _, _) = CreateHandler([existingSession]);
        var command = new StartAiPracticeSessionCommand("everyday-intro", ForceNew: false);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(100, result.Id);
        Assert.Equal("everyday-intro", result.ScenarioId);
        Assert.Equal("Active", result.Status);
        Assert.Equal(2, result.Turns.Count);
        Assert.Equal("Hello! How was your week?", result.Turns[0].Content);
        Assert.Equal("It was great, thank you!", result.Turns[1].Content);
    }

    [Fact]
    public async Task Handle_ActiveSessionExistsAndForceNewTrue_WithNoUserTurns_RemovesOldSessionAndCreatesNew()
    {
        // Arrange
        var oldSession = new AiPracticeSession
        {
            Id = 200,
            StudentId = StudentId,
            ScenarioId = "everyday-intro",
            ScenarioTitle = "Daily Life & School Chat",
            AiRole = "Friendly Classmate",
            CefrLevel = "A2",
            TargetSkillName = "Speaking & Listening",
            Status = "Active",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
            Turns = new List<AiPracticeTurn>
            {
                new()
                {
                    Id = 10,
                    SessionId = 200,
                    Role = "assistant",
                    Content = "Hello there!",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-5)
                }
            }
        };

        var sessionsList = new List<AiPracticeSession> { oldSession };
        var (handler, contextMock, _) = CreateHandler(sessionsList);
        var command = new StartAiPracticeSessionCommand("everyday-intro", ForceNew: true);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        contextMock.Verify(c => c.AiPracticeSessions.Remove(oldSession), Times.Once);
        Assert.NotEqual(200, result.Id);
        Assert.Equal("everyday-intro", result.ScenarioId);
        Assert.Equal("Active", result.Status);
    }

    [Fact]
    public async Task Handle_ActiveSessionExistsAndForceNewTrue_WithUserTurns_AbandonsOldSessionAndCreatesNew()
    {
        // Arrange
        var oldSession = new AiPracticeSession
        {
            Id = 300,
            StudentId = StudentId,
            ScenarioId = "everyday-intro",
            ScenarioTitle = "Daily Life & School Chat",
            AiRole = "Friendly Classmate",
            CefrLevel = "A2",
            TargetSkillName = "Speaking & Listening",
            Status = "Active",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-15),
            Turns = new List<AiPracticeTurn>
            {
                new()
                {
                    Id = 20,
                    SessionId = 300,
                    Role = "assistant",
                    Content = "Hello!",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-15)
                },
                new()
                {
                    Id = 21,
                    SessionId = 300,
                    Role = "user",
                    Content = "Hello! I practiced English today.",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10)
                }
            }
        };

        var sessionsList = new List<AiPracticeSession> { oldSession };
        var (handler, contextMock, _) = CreateHandler(sessionsList);
        var command = new StartAiPracticeSessionCommand("everyday-intro", ForceNew: true);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("Abandoned", oldSession.Status);
        contextMock.Verify(c => c.AiPracticeSessions.Remove(oldSession), Times.Never);
        Assert.NotEqual(300, result.Id);
        Assert.Equal("Active", result.Status);
    }

    [Fact]
    public async Task Handle_NoActiveSessionExists_CreatesNewSession()
    {
        // Arrange
        var (handler, _, _) = CreateHandler([]);
        var command = new StartAiPracticeSessionCommand(
            ScenarioId: "music-movies",
            ScenarioTitle: "Favorite Music & Movies",
            AiRole: "Film Partner",
            CefrLevel: "B1",
            ForceNew: false);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("music-movies", result.ScenarioId);
        Assert.Equal("Favorite Music & Movies", result.ScenarioTitle);
        Assert.Equal("Active", result.Status);
        Assert.Single(result.Turns);
        Assert.Equal("assistant", result.Turns[0].Role);
    }

    private static (StartAiPracticeSessionCommandHandler Handler, Mock<IApplicationDbContext> Context, Mock<ISender> Sender) CreateHandler(
        List<AiPracticeSession> sessions)
    {
        var studentUser = new User
        {
            Id = StudentId,
            Email = "student@helix.local",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };

        var contextMock = new Mock<IApplicationDbContext>();
        contextMock.Setup(c => c.Users).Returns(new List<User> { studentUser }.BuildMockDbSet().Object);
        contextMock.Setup(c => c.AiPracticeSessions).Returns(sessions.BuildMockDbSet().Object);
        contextMock.Setup(c => c.AiPracticeTurns).Returns(new List<AiPracticeTurn>().BuildMockDbSet().Object);
        contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(StudentId.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 10, 29, 12, 0, 0, DateTimeKind.Utc));

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://cdn.helix.local/presigned/sample.webm");

        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto(
                EffectiveCefrLevel: "A2",
                EffectiveCourseLevel: "Elementary",
                StrongestSkill: null,
                WeakestSkill: null,
                ActiveWeaknesses: [],
                LearningGoals: ["Speaking fluently"],
                DeviceAvailability: ["Laptop"],
                LastMentorFeedback: null,
                StreakDays: 1,
                WeeklyActiveDays: [1, 2]));

        var handler = new StartAiPracticeSessionCommandHandler(
            contextMock.Object,
            currentUser.Object,
            clock.Object,
            sender.Object,
            storage.Object);

        return (handler, contextMock, sender);
    }
}
