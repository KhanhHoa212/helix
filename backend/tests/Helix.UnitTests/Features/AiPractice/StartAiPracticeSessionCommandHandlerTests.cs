using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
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

        var (handler, _, studentContext) = CreateHandler([existingSession]);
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
        // The resumed call's next turn should not wait on the student's context either.
        studentContext.Verify(c => c.Prefetch(StudentId, 100), Times.Once);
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
        var (handler, _, studentContext) = CreateHandler([]);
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
        // The level sent with the request (the scenario's) is ignored: a student with no speaking level yet is held at A1 (8 turns).
        Assert.Equal("A1", result.CefrLevel);
        Assert.Equal(8, result.CallState!.MaxUserTurns);
        Assert.Single(result.Turns);
        Assert.Equal("assistant", result.Turns[0].Role);
        // Loaded in the background while the greeting plays, so the first turn does not wait on it.
        studentContext.Verify(c => c.Prefetch(StudentId, It.IsAny<long>()), Times.Once);
    }

    [Fact]
    public async Task Handle_FreeChat_HasNoGoalsAndNoTurnLimit_WhateverTheRequestSends()
    {
        // Arrange
        var (handler, _, _) = CreateHandler([]);
        var command = new StartAiPracticeSessionCommand(
            ScenarioId: "free-chat",
            ScenarioTitle: "Free Chat",
            AiRole: "Friendly Chat Partner",
            OpeningPrompt: "Hi, I'm Maya! What's on your mind?",
            // A request cannot give a free chat goals: the server decides what a free chat is.
            Objectives: ["Say hello", "Say goodbye"]);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("free-chat", result.ScenarioId);
        Assert.Empty(result.CallState!.Objectives);
        Assert.Equal(0, result.CallState.MaxUserTurns);
        Assert.False(result.CallState.HasEnded);
        Assert.False(result.CallState.CanExtend);
        Assert.Equal("Hi, I'm Maya! What's on your mind?", Assert.Single(result.Turns).Content);
    }

    [Fact]
    public async Task Handle_FreeChat_NeverEndsHoweverLongItRuns()
    {
        var (handler, _, _) = CreateHandler([]);
        var started = await handler.Handle(
            new StartAiPracticeSessionCommand("free-chat", "Free Chat", AiRole: "Friendly Chat Partner", OpeningPrompt: "Hi!"),
            CancellationToken.None);

        // 0 = no limit: not even a hundred turns, with nothing done, ends a free chat.
        var session = new AiPracticeSession { MaxUserTurns = 0, Status = "Active" };
        Assert.False(AiCallPlan.HasEnded(session, [], userTurnCount: 100));
        Assert.False(started.CallState!.HasEnded);
    }

    private static (StartAiPracticeSessionCommandHandler Handler, Mock<IApplicationDbContext> Context, Mock<IStudentAiContextCache> StudentContext) CreateHandler(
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

        var studentContext = new Mock<IStudentAiContextCache>();

        var handler = new StartAiPracticeSessionCommandHandler(
            contextMock.Object,
            currentUser.Object,
            clock.Object,
            storage.Object,
            studentContext.Object);

        return (handler, contextMock, studentContext);
    }
}
