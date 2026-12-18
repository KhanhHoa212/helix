using System.IO;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using Microsoft.Extensions.Logging.Abstractions;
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
    public async Task Handle_WhenSilenceOrInaudibleAudio_StoresNoSpeechDetected()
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

        var silenceEvaluation = new GeminiRoleplayEvaluationResult(
            StudentTranscript: "",
            Feedback: new AiTurnFeedbackDto(
                Score: 0,
                GrammarNote: "No speech was detected in your recording.",
                CorrectedSentence: "",
                Words: []),
            AiReplyText: "I'm sorry, I couldn't hear you. Could you please say that again?",
            SuggestedReplies: ["I'd like a coffee, please.", "What drinks do you have?"]);

        var (handler, _, contextMock) = CreateHandler([session], silenceEvaluation);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("silent-audio"));
        var command = new SendAiPracticeTurnCommand(
            SessionId: 1,
            Text: null,
            AudioStream: audioStream,
            AudioFileName: "silent.webm",
            AudioContentType: "audio/webm",
            AudioFileSize: 12);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.Count);
        var userTurn = result[0];
        Assert.Equal("[No speech detected]", userTurn.Content);
        Assert.NotNull(userTurn.Feedback);
        Assert.Equal(0, userTurn.Feedback.Score);

        var assistantTurn = result[1];
        Assert.Equal("I'm sorry, I couldn't hear you. Could you please say that again?", assistantTurn.Content);
    }

    [Fact]
    public async Task Handle_WhenVietnameseSpeech_ProvidesSmartLanguageBridgeAndDoesNotFlagAsNoSpeech()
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

        var bridgeEvaluation = new GeminiRoleplayEvaluationResult(
            StudentTranscript: "Cho tôi một ly cà phê sữa đá",
            Feedback: new AiTurnFeedbackDto(
                Score: 55,
                GrammarNote: "Bạn vừa nói tiếng Việt. Trong tiếng Anh, để gọi món này bạn nói: 'Could I have an iced milk coffee with less sugar, please?'.",
                CorrectedSentence: "Could I have an iced milk coffee with less sugar, please?",
                DetectedLanguage: "vi"),
            AiReplyText: "I got you! In English, you can say: 'Could I have an iced milk coffee with less sugar, please?'. Let's try saying that together!",
            SuggestedReplies: ["Could I have an iced milk coffee, please?", "How much is an iced milk coffee?"]);

        var (handler, _, _) = CreateHandler([session], bridgeEvaluation);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("vietnamese-audio"));
        var command = new SendAiPracticeTurnCommand(
            SessionId: 1,
            Text: null,
            AudioStream: audioStream,
            AudioFileName: "vietnamese.webm",
            AudioContentType: "audio/webm",
            AudioFileSize: 20);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.Count);
        var userTurn = result[0];
        Assert.Equal("Cho tôi một ly cà phê sữa đá", userTurn.Content);
        Assert.NotEqual("[No speech detected]", userTurn.Content);
        Assert.NotNull(userTurn.Feedback);
        Assert.Equal(55, userTurn.Feedback.Score);
        Assert.Equal("vi", userTurn.Feedback.DetectedLanguage);
        Assert.Equal("Could I have an iced milk coffee with less sugar, please?", userTurn.Feedback.CorrectedSentence);

        var assistantTurn = result[1];
        Assert.Contains("In English, you can say", assistantTurn.Content);
    }

    private static AiPracticeSession MissionSession(int maxTurns, int userTurnsSoFar, params string[] goals) => new()
    {
        Id = 1,
        StudentId = 10,
        Status = "Active",
        ScenarioId = "cafe-order",
        ScenarioTitle = "Ordering at a Cafe",
        TargetSkillName = "Speaking",
        CefrLevel = "A2",
        MaxUserTurns = maxTurns,
        ObjectivesJson = AiCallPlan.SerializeObjectives(AiCallPlan.CreateObjectives(goals)),
        Turns = Enumerable.Range(0, userTurnsSoFar)
            .Select(i => new AiPracticeTurn { Id = 500 + i, Role = "user", Content = $"answer {i}", CreatedAt = DateTimeOffset.UnixEpoch.AddMinutes(i) })
            .ToList()
    };

    private static GeminiRoleplayEvaluationResult Reply(string text, params int[] completed) => new(
        StudentTranscript: "I'd like a latte, please.",
        Feedback: new AiTurnFeedbackDto(Score: 85, GrammarNote: null, CorrectedSentence: null),
        AiReplyText: text,
        SuggestedReplies: ["Thanks!"],
        CompletedObjectives: completed);

    private static SendAiPracticeTurnCommand TextTurn() => new(1, "I'd like a latte, please.", null, null, null, null);

    [Fact]
    public async Task Handle_MissionTurn_MarksGoalsAndPassesPlanToGemini()
    {
        var session = MissionSession(10, 2, "Greet the barista", "Order a drink", "Pay");
        AiRoleplayPromptContext? sent = null;
        var (handler, _, _) = CreateHandler([session], Reply("Great choice! Anything else?", 2), ctx => sent = ctx);

        var result = await handler.Handle(TextTurn(), CancellationToken.None);

        Assert.Equal(7, sent!.TurnsLeftAfterThis); // 10 - 2 done - this one
        Assert.True(sent.CloseWhenGoalsDone);
        Assert.Equal(3, sent.Objectives!.Count);

        var state = result[1].CallState!;
        Assert.Equal([false, true, false], state.Objectives.Select(o => o.Completed));
        Assert.Equal(3, state.UserTurnCount);
        Assert.False(state.HasEnded);
        Assert.True(state.CanExtend);
    }

    [Fact]
    public async Task Handle_LastGoalDone_EndsTheCall()
    {
        var session = MissionSession(10, 3, "Order a drink");
        var (handler, _, _) = CreateHandler([session], Reply("Enjoy your latte, bye!", 1));

        var result = await handler.Handle(TextTurn(), CancellationToken.None);

        Assert.True(result[1].CallState!.HasEnded);
    }

    [Fact]
    public async Task Handle_FinalTurnByLimit_EndsTheCall()
    {
        var session = MissionSession(8, 7);
        AiRoleplayPromptContext? sent = null;
        var (handler, _, _) = CreateHandler([session], Reply("It was nice talking, bye!"), ctx => sent = ctx);

        var result = await handler.Handle(TextTurn(), CancellationToken.None);

        Assert.Equal(0, sent!.TurnsLeftAfterThis);
        Assert.True(result[1].CallState!.HasEnded);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_RecordsWhetherAHintWasOnScreen_OnTheTurnsFeedback(bool usedHint)
    {
        var (handler, _, _) = CreateHandler([MissionSession(10, 0, "Order a drink")]);

        var result = await handler.Handle(TextTurn() with { UsedHint = usedHint }, CancellationToken.None);

        Assert.Equal(usedHint, result[0].Feedback!.UsedHint);
    }

    [Fact]
    public async Task Handle_A1Scenario_RunsGuidedModeAndReturnsVietnameseMeanings()
    {
        var session = MissionSession(8, 0, "Order a drink");
        session.CefrLevel = "A1";
        AiRoleplayPromptContext? sent = null;
        var reply = Reply("Sure! Hot or iced?") with
        {
            AiReplyVi = "Được thôi! Nóng hay đá?",
            SuggestedRepliesVi = ["Cảm ơn!"]
        };
        var (handler, _, _) = CreateHandler([session], reply, ctx => sent = ctx);

        var result = await handler.Handle(TextTurn(), CancellationToken.None);

        Assert.True(sent!.IsGuided);
        Assert.Equal("Được thôi! Nóng hay đá?", result[1].ContentVi);
        Assert.Equal(["Cảm ơn!"], result[1].SuggestedRepliesVi);
    }

    [Fact]
    public async Task Handle_A2Scenario_IsNotGuided()
    {
        var session = MissionSession(10, 0, "Order a drink");
        AiRoleplayPromptContext? sent = null;
        var (handler, _, _) = CreateHandler([session], Reply("Sure!"), ctx => sent = ctx);

        var result = await handler.Handle(TextTurn(), CancellationToken.None);

        Assert.False(sent!.IsGuided);
        Assert.Null(result[1].ContentVi);
    }

    [Theory]
    [InlineData("vi")]
    [InlineData("mixed")]
    public async Task Handle_VietnameseTurn_UsesATurnButCompletesNoGoal(string language)
    {
        var session = MissionSession(10, 3, "Order a drink");
        var reply = Reply("In English you can say: a latte, please!", 1) with
        {
            StudentTranscript = "Cho tôi một ly latte",
            Feedback = new AiTurnFeedbackDto(0, null, "A latte, please.", DetectedLanguage: language)
        };
        var (handler, _, _) = CreateHandler([session], reply);

        var result = await handler.Handle(TextTurn(), CancellationToken.None);

        var state = result[1].CallState!;
        Assert.False(state.Objectives.Single().Completed);
        Assert.False(state.HasEnded);
        Assert.Equal(4, state.UserTurnCount);
    }

    [Fact]
    public async Task Handle_SpokenTurn_UsesDedicatedRecordingPrefix()
    {
        var storage = new Mock<IFileStorageService>();
        var (handler, _, _) = CreateHandler([ActiveSession()], storageMock: storage);
        using var audio = new MemoryStream([1, 2, 3]);

        await handler.Handle(SpokenTurn(audio), CancellationToken.None);

        storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), "a.webm", "audio/webm",
            It.IsRegex(@"^uploads/speaking-recordings/2026/10/29/[a-f0-9]{32}\.webm$"),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(1, 900)]
    [InlineData(604500, 300)]
    [InlineData(604800, 0)]
    [InlineData(691200, 0)]
    [InlineData(691200, 900, true)]
    public async Task MapTurn_RecordingAge_CapsPlaybackWithoutChangingHistory(
        int ageSeconds, int expectedSeconds, bool legacy = false)
    {
        var now = new DateTime(2026, 12, 17, 12, 0, 0, DateTimeKind.Utc);
        var clock = Mock.Of<IDateTimeService>(c => c.UtcNow == now);
        var key = legacy ? "uploads/old.webm" : "uploads/speaking-recordings/sample.webm";
        var turn = new AiPracticeTurn { Role = "user", Content = "Hello", AudioStorageKey = key,
            CreatedAt = now.AddSeconds(-ageSeconds) };
        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.GetPresignedUrlAsync(key, TimeSpan.FromSeconds(expectedSeconds), CancellationToken.None))
            .ReturnsAsync("signed");

        var dto = Assert.Single(await AiTurnMapper.ToDtosAsync([turn], storage.Object, clock, CancellationToken.None));

        Assert.Equal("Hello", dto.Content);
        Assert.Equal(key, turn.AudioStorageKey);
        Assert.Equal(expectedSeconds == 0 ? null : "signed", dto.AudioUrl);
        if (expectedSeconds == 0) storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Handle_StorageFails_SavesTheTurnWithoutPlayback()
    {
        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new HttpRequestException("R2 unavailable"));
        var (handler, _, context) = CreateHandler([ActiveSession()], storageMock: storage);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("fake-audio-bytes"));
        var result = await handler.Handle(SpokenTurn(audioStream), CancellationToken.None);

        Assert.Equal("Hello there!", result[1].Content);
        Assert.Null(result[0].AudioUrl);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_SecondTurnWhileFirstIsRunning_IsRejectedAndDoesNotCallGemini()
    {
        var session = ActiveSession();
        session.Id = 77; // own lock key, so no other test in this class can hold it
        var (handler, aiService, _) = CreateHandler([session]);
        var gemini = new TaskCompletionSource<GeminiRoleplayEvaluationResult>();
        aiService.Setup(s => s.EvaluateAndReplyTurnAsync(
                It.IsAny<AiRoleplayPromptContext>(), It.IsAny<string?>(), It.IsAny<byte[]?>(), It.IsAny<string?>(),
                It.IsAny<Func<AiTurnPreviewDto, CancellationToken, Task>?>(), It.IsAny<CancellationToken>()))
            .Returns(gemini.Task);

        var first = handler.Handle(new SendAiPracticeTurnCommand(77, "Hello", null, null, null, null), CancellationToken.None);
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SendAiPracticeTurnCommand(77, "Hello again", null, null, null, null), CancellationToken.None));

        Assert.Equal("AI_TURN_IN_PROGRESS", ex.Code);
        gemini.SetResult(new GeminiRoleplayEvaluationResult("Hello", new AiTurnFeedbackDto(80, null, null), "Hi!", []));
        await first;
        aiService.Verify(
            s => s.EvaluateAndReplyTurnAsync(It.IsAny<AiRoleplayPromptContext>(), It.IsAny<string?>(), It.IsAny<byte[]?>(), It.IsAny<string?>(), It.IsAny<Func<AiTurnPreviewDto, CancellationToken, Task>?>(), It.IsAny<CancellationToken>()),
            Times.Once);

        // The lock is released once the turn is done: the next turn goes through.
        await handler.Handle(new SendAiPracticeTurnCommand(77, "Next", null, null, null, null), CancellationToken.None);
    }

    [Fact]
    public async Task Handle_UnclearSpeech_IsNotScoredAgainstTheGuessedWords()
    {
        var queue = new Mock<IPronunciationScoringQueue>();
        var (handler, _, _) = CreateHandler(
            [ActiveSession()],
            new GeminiRoleplayEvaluationResult(
                "I want a y place",
                new AiTurnFeedbackDto(0, "That part sounded unclear.", null, UnclearPhrase: "a y place"),
                "Sorry, how many plates?", []),
            scoringQueue: queue);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("fake-audio-bytes"));
        await handler.Handle(SpokenTurn(audioStream), CancellationToken.None);

        queue.Verify(q => q.Enqueue(It.IsAny<PronunciationScoringJob>()), Times.Never);
    }

    [Fact]
    public async Task Handle_CallAlreadyEnded_RejectsTurnWithoutCallingGemini()
    {
        var session = MissionSession(8, 8);
        var (handler, aiService, _) = CreateHandler([session]);

        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(TextTurn(), CancellationToken.None));

        Assert.Equal("AI_CALL_ENDED", ex.Code);
        aiService.Verify(
            s => s.EvaluateAndReplyTurnAsync(It.IsAny<AiRoleplayPromptContext>(), It.IsAny<string?>(), It.IsAny<byte[]?>(), It.IsAny<string?>(), It.IsAny<Func<AiTurnPreviewDto, CancellationToken, Task>?>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    private static (SendAiPracticeTurnCommandHandler Handler, Mock<IAiPersonalizationService> AiService, Mock<IApplicationDbContext> Context) CreateHandler(
        List<AiPracticeSession> sessions,
        GeminiRoleplayEvaluationResult? evaluationResult = null,
        Action<AiRoleplayPromptContext>? onEvaluateTurn = null,
        Mock<IPronunciationScoringQueue>? scoringQueue = null,
        Mock<IStudentAiContextCache>? studentContext = null,
        Mock<IFileStorageService>? storageMock = null)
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

        var storage = storageMock ?? new Mock<IFileStorageService>();
        if (storageMock is null)
        {
            storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((Stream _, string _, string _, string key, CancellationToken _) => key);
            storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync("https://cdn.helix.local/presigned/sample.webm");
        }

        var aiService = new Mock<IAiPersonalizationService>();
        var defaultEvaluation = evaluationResult ?? new GeminiRoleplayEvaluationResult(
            StudentTranscript: "Hello",
            Feedback: new AiTurnFeedbackDto(Score: 80, GrammarNote: null, CorrectedSentence: null),
            AiReplyText: "Hello there!",
            SuggestedReplies: ["How are you?"]);

        aiService.Setup(s => s.EvaluateAndReplyTurnAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<string?>(),
                It.IsAny<byte[]?>(),
                It.IsAny<string?>(),
                It.IsAny<Func<AiTurnPreviewDto, CancellationToken, Task>?>(),
                It.IsAny<CancellationToken>()))
            .Callback<AiRoleplayPromptContext, string?, byte[]?, string?, Func<AiTurnPreviewDto, CancellationToken, Task>?, CancellationToken>((ctx, _, _, _, _, _) =>
            {
                onEvaluateTurn?.Invoke(ctx);
            })
            .ReturnsAsync(defaultEvaluation);

        studentContext ??= StudentContextCache();
        scoringQueue ??= new Mock<IPronunciationScoringQueue>();

        var handler = new SendAiPracticeTurnCommandHandler(
            contextMock.Object,
            currentUser.Object,
            clock.Object,
            storage.Object,
            aiService.Object,
            scoringQueue.Object,
            studentContext.Object,
            NullLogger<SendAiPracticeTurnCommandHandler>.Instance);

        return (handler, aiService, contextMock);
    }

    private static Mock<IStudentAiContextCache> StudentContextCache()
    {
        var cache = new Mock<IStudentAiContextCache>();
        cache.Setup(c => c.GetAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto(
                LearningGoals: ["Travel English"],
                DeviceAvailability: ["Mobile"],
                StrongestSkill: null,
                WeakestSkill: null,
                ActiveWeaknesses: [],
                LastMentorFeedback: null));
        return cache;
    }

    private static AiPracticeSession ActiveSession() => new()
    {
        Id = 1,
        StudentId = 10,
        Status = "Active",
        ScenarioId = "coffee-ordering",
        ScenarioTitle = "Ordering Coffee",
        TargetSkillName = "Speaking",
        Turns = []
    };

    private static SendAiPracticeTurnCommand SpokenTurn(MemoryStream audio) =>
        new(1, null, audio, "a.webm", "audio/webm", audio.Length);

    [Fact]
    public async Task Handle_SpokenEnglishTurn_QueuesGopScoringWithTranscriptAndDoesNotWaitForIt()
    {
        var queue = new Mock<IPronunciationScoringQueue>();
        var (handler, _, _) = CreateHandler(
            [ActiveSession()],
            new GeminiRoleplayEvaluationResult(
                "I'd like a coffee, please.",
                new AiTurnFeedbackDto(78, null, null),
                "Sure!", []),
            scoringQueue: queue);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("fake-audio-bytes"));
        var result = await handler.Handle(SpokenTurn(audioStream), CancellationToken.None);

        queue.Verify(q => q.Enqueue(It.Is<PronunciationScoringJob>(job =>
            job.SessionId == 1 &&
            job.ReferenceText == "I'd like a coffee, please." &&
            job.FileName == "a.webm" &&
            job.ContentType == "audio/webm" &&
            job.AudioBytes.Length == 16)), Times.Once);

        // Reply comes back immediately with Gemini's feedback; acoustic scores arrive later.
        Assert.Equal(78, result[0].Feedback!.Score);
        Assert.Null(result[0].Feedback!.PronunciationScores);
        Assert.Equal("Sure!", result[1].Content);
    }

    [Theory]
    [InlineData("Cho tôi một ly cà phê", "vi")]
    [InlineData("", "en")]
    [InlineData("[Silence]", "en")]
    public async Task Handle_VietnameseOrSilentAudio_DoesNotQueueScoring(string transcript, string language)
    {
        var queue = new Mock<IPronunciationScoringQueue>();
        var (handler, _, _) = CreateHandler(
            [ActiveSession()],
            new GeminiRoleplayEvaluationResult(
                transcript,
                new AiTurnFeedbackDto(50, null, null, DetectedLanguage: language),
                "Hi!", []),
            scoringQueue: queue);

        using var audioStream = new MemoryStream(Encoding.UTF8.GetBytes("fake-audio-bytes"));
        await handler.Handle(SpokenTurn(audioStream), CancellationToken.None);

        queue.Verify(q => q.Enqueue(It.IsAny<PronunciationScoringJob>()), Times.Never);
    }

    [Fact]
    public async Task Handle_TextOnlyTurn_DoesNotQueueScoring()
    {
        var queue = new Mock<IPronunciationScoringQueue>();
        var (handler, _, _) = CreateHandler([ActiveSession()], scoringQueue: queue);

        await handler.Handle(new SendAiPracticeTurnCommand(1, "Hello", null, null, null, null), CancellationToken.None);

        queue.Verify(q => q.Enqueue(It.IsAny<PronunciationScoringJob>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ReadsStudentContextFromTheCallCache()
    {
        // Loading once per call (and the prefetch at call start) is IStudentAiContextCache's job:
        // the turn asks it for this student's context in this call.
        var studentContext = StudentContextCache();
        var (handler, _, _) = CreateHandler([ActiveSession()], studentContext: studentContext);

        await handler.Handle(new SendAiPracticeTurnCommand(1, "Hello", null, null, null, null), CancellationToken.None);

        studentContext.Verify(c => c.GetAsync(10, 1, It.IsAny<CancellationToken>()), Times.Once);
    }
}
