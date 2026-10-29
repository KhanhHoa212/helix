using System.IO;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class SendAiPracticeTurnCommandHandlerTests
{
    [Fact]
    public async Task Handle_WhenSessionNotFound_ThrowsNotFoundException()
    {
        // Arrange
        var (handler, _, _) = CreateHandler([]);
        var command = new SendAiPracticeTurnCommand(
            SessionId: 999,
            Text: "Hello AI",
            AudioStream: null,
            AudioFileName: null,
            AudioContentType: null,
            AudioFileSize: null);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenSessionNotActive_ThrowsConflictException()
    {
        // Arrange
        var session = new AiPracticeSession
        {
            Id = 1,
            StudentId = 10,
            Status = "Completed",
            ScenarioId = "airport-customs",
            ScenarioTitle = "Airport Customs",
            TargetSkillName = "Speaking"
        };
        var (handler, _, _) = CreateHandler([session]);
        var command = new SendAiPracticeTurnCommand(
            SessionId: 1,
            Text: "Hello AI",
            AudioStream: null,
            AudioFileName: null,
            AudioContentType: null,
            AudioFileSize: null);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_SpokenTurn_ReturnsWordLevelPronunciationAndClinic()
    {
        // Arrange
        var session = new AiPracticeSession
        {
            Id = 1,
            StudentId = 10,
            Status = "Active",
            ScenarioId = "coffee-ordering",
            ScenarioTitle = "Ordering Coffee",
            TargetSkillName = "Speaking",
            Turns = []
        };

        var wordsBreakdown = new List<AiWordPronunciationDto>
        {
            new("I'd", 90, "good"),
            new("like", 88, "good"),
            new("a", 92, "good"),
            new("coffee", 55, "bad", "Nuốt âm /i:/ cuối", "/ˈkɒfi/", "/kɒf/"),
            new("please", 70, "warning", "Âm /z/ phát âm thành /s/", "/pliːz/", "/pliːs/")
        };

        var evaluationResult = new GeminiRoleplayEvaluationResult(
            StudentTranscript: "I'd like a coffee please",
            Feedback: new AiTurnFeedbackDto(
                Score: 78,
                GrammarNote: "Good grammar.",
                PronunciationNote: "Watch your ending sounds.",
                CorrectedSentence: "I'd like a hot coffee, please.",
                Words: wordsBreakdown,
                VietnameseMistakeClinic: "Học sinh Việt thường nuốt âm đuôi /z/ thành /s/."),
            AiReplyText: "Sure! What size would you like?",
            SuggestedReplies: ["Small, please.", "Large with milk."],
            DetectedWeaknessToTrack: "Ending sounds /z/");

        var (handler, aiServiceMock, _) = CreateHandler([session], evaluationResult);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("fake-audio-bytes"));
        var command = new SendAiPracticeTurnCommand(
            SessionId: 1,
            Text: null,
            AudioStream: audioStream,
            AudioFileName: "test.webm",
            AudioContentType: "audio/webm",
            AudioFileSize: 16);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.Count);
        var userTurn = result[0];
        var assistantTurn = result[1];

        Assert.Equal("user", userTurn.Role);
        Assert.NotNull(userTurn.Feedback);
        Assert.Equal(78, userTurn.Feedback.Score);
        Assert.NotNull(userTurn.Feedback.Words);
        Assert.Equal(5, userTurn.Feedback.Words.Count);
        Assert.Equal("Nuốt âm /i:/ cuối", userTurn.Feedback.Words[3].Issue);
        Assert.NotNull(userTurn.Feedback.VietnameseMistakeClinic);

        Assert.Equal("assistant", assistantTurn.Role);
        Assert.Equal("Sure! What size would you like?", assistantTurn.Content);
        Assert.Equal(2, assistantTurn.SuggestedReplies!.Count);
    }

    [Fact]
    public async Task Handle_RetryTurn_PassesIsRetryAndTargetSentenceToAiService()
    {
        // Arrange
        var previousTurn = new AiPracticeTurn
        {
            Id = 101,
            SessionId = 1,
            Role = "user",
            Content = "I want to go restaurant",
            FeedbackJson = JsonSerializer.Serialize(new AiTurnFeedbackDto(
                Score: 50,
                GrammarNote: "Missing article 'the' or 'a'",
                PronunciationNote: "Missed ending /t/ in restaurant",
                CorrectedSentence: "I want to go to a restaurant."))
        };

        var session = new AiPracticeSession
        {
            Id = 1,
            StudentId = 10,
            Status = "Active",
            ScenarioId = "travel-directions",
            ScenarioTitle = "Asking Directions",
            TargetSkillName = "Speaking",
            Turns = [previousTurn]
        };

        var evaluationResult = new GeminiRoleplayEvaluationResult(
            StudentTranscript: "I want to go to a restaurant",
            Feedback: new AiTurnFeedbackDto(
                Score: 88,
                GrammarNote: "Perfect correction!",
                PronunciationNote: "Good /t/ sound at the end.",
                CorrectedSentence: "I want to go to a restaurant.",
                Words: [new("restaurant", 88, "good")],
                VietnameseMistakeClinic: null,
                RetryComparisonNote: "Tuyệt vời! Lần này bạn đã phát âm rõ âm /t/ ở cuối từ 'restaurant', điểm tăng từ 50 lên 88!"),
            AiReplyText: "There is an Italian restaurant right around the corner.",
            SuggestedReplies: ["Thank you!", "Is it expensive?"],
            DetectedWeaknessToTrack: null);

        AiRoleplayPromptContext? capturedContext = null;
        var (handler, aiServiceMock, _) = CreateHandler(
            [session],
            evaluationResult,
            onEvaluateTurn: ctx => capturedContext = ctx);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("fake-audio-retry"));
        var command = new SendAiPracticeTurnCommand(
            SessionId: 1,
            Text: null,
            AudioStream: audioStream,
            AudioFileName: "retry.webm",
            AudioContentType: "audio/webm",
            AudioFileSize: 16,
            RetryOfTurnId: 101);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(capturedContext);
        Assert.True(capturedContext.IsRetry);
        Assert.Equal("I want to go restaurant", capturedContext.TargetSentenceForRetry);
        Assert.Contains("Missed ending /t/", capturedContext.PreviousMistakeNote);

        var userTurn = result[0];
        Assert.Equal(88, userTurn.Feedback!.Score);
        Assert.NotNull(userTurn.Feedback.RetryComparisonNote);
        Assert.Contains("Lần này bạn đã phát âm rõ âm /t/", userTurn.Feedback.RetryComparisonNote);
    }

    private static (SendAiPracticeTurnCommandHandler Handler, Mock<IAiPersonalizationService> AiService, Mock<IApplicationDbContext> Context) CreateHandler(
        List<AiPracticeSession> sessions,
        GeminiRoleplayEvaluationResult? evaluationResult = null,
        Action<AiRoleplayPromptContext>? onEvaluateTurn = null)
    {
        var contextMock = new Mock<IApplicationDbContext>();
        contextMock.Setup(c => c.AiPracticeSessions).Returns(sessions.BuildMockDbSet().Object);
        contextMock.Setup(c => c.AiPracticeTurns).Returns(new List<AiPracticeTurn>().BuildMockDbSet().Object);
        contextMock.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>().BuildMockDbSet().Object);
        contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 10, 29, 12, 0, 0, DateTimeKind.Utc));

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.UploadFileAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("audio-keys/sample.webm");
        storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://cdn.helix.local/presigned/sample.webm");

        var aiService = new Mock<IAiPersonalizationService>();
        var defaultEvaluation = evaluationResult ?? new GeminiRoleplayEvaluationResult(
            StudentTranscript: "Hello",
            Feedback: new AiTurnFeedbackDto(Score: 80, GrammarNote: null, PronunciationNote: null, CorrectedSentence: null),
            AiReplyText: "Hello there!",
            SuggestedReplies: ["How are you?"],
            DetectedWeaknessToTrack: null);

        aiService.Setup(s => s.EvaluateAndReplyTurnAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<string?>(),
                It.IsAny<byte[]?>(),
                It.IsAny<string?>(),
                It.IsAny<CancellationToken>()))
            .Callback<AiRoleplayPromptContext, string?, byte[]?, string?, CancellationToken>((ctx, _, _, _, _) =>
            {
                onEvaluateTurn?.Invoke(ctx);
            })
            .ReturnsAsync(defaultEvaluation);

        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto(
                EffectiveCefrLevel: "B1",
                EffectiveCourseLevel: "Intermediate",
                LearningGoals: ["Travel English"],
                DeviceAvailability: ["Mobile"],
                StrongestSkill: null,
                WeakestSkill: null,
                ActiveWeaknesses: [],
                LastMentorFeedback: null));

        var handler = new SendAiPracticeTurnCommandHandler(
            contextMock.Object,
            currentUser.Object,
            clock.Object,
            storage.Object,
            aiService.Object,
            sender.Object);

        return (handler, aiService, contextMock);
    }
}
