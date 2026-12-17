using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class PronunciationSessionStatsTests
{
    internal static AiTurnFeedbackDto ScoredTurn(int overall, int fluency, params (string Word, (string Phone, int Score)[] Phones)[] words) =>
        new(80, null, null,
            Words: words.Select(w => new AiWordPronunciationDto(
                w.Word, 80, "good",
                Phones: w.Phones.Select(p => new AiPhonePronunciationDto(p.Phone, p.Score, p.Score >= 60 ? "good" : "bad")).ToList()))
                .ToList(),
            PronunciationScores: new AiPronunciationScoresDto(overall, fluency, 100, 3.5, 2.0, "x"));

    [Fact]
    public void Build_WithoutAnyScoredTurn_ReturnsNull()
    {
        Assert.Null(PronunciationSessionStats.Build([null, new AiTurnFeedbackDto(80, null, null)]));
    }

    /// <summary>Five words whose final /s/ is weak every time (a typical Vietnamese ending error).</summary>
    internal static (string Word, (string Phone, int Score)[] Phones)[] WeakFinalS() =>
    [
        ("cats", [("k", 90), ("æ", 80), ("t", 85), ("s", 30)]),
        ("books", [("b", 90), ("ʊ", 50), ("k", 92), ("s", 40)]),
        ("likes", [("l", 88), ("aɪ", 90), ("k", 90), ("s", 50)]),
        ("bus", [("b", 95), ("ʌ", 92), ("s", 20)]),
        ("yes", [("j", 95), ("ɛ", 40), ("s", 55)])
    ];

    [Fact]
    public void Build_ReportsAReliableSoundThatIsWeakMostOfTheTime()
    {
        var words = WeakFinalS();
        var stats = PronunciationSessionStats.Build(
        [
            ScoredTurn(70, 90, words[..3]),
            ScoredTurn(90, 80, [.. words[3..], ("think", [("θ", 20), ("ɪ", 90), ("ŋ", 85), ("k", 95)])]),
            null
        ])!;

        Assert.Equal(2, stats.ScoredTurns);
        var sound = Assert.Single(stats.WeakSounds); // not /θ/, /ʊ/ or /ɛ/: too few samples or unreliable
        Assert.Equal("s", sound.Phone);
        Assert.Equal(5, sound.WeakCount);
        Assert.Equal(39, sound.AverageScore); // (30 + 40 + 50 + 20 + 55) / 5
        Assert.Equal(["bus", "cats", "books"], sound.ExampleWords); // worst first
    }

    [Fact]
    public void Build_IgnoresSoundsTheScorerIsUnreliableOn_AndSoundsWeakOnlySometimes()
    {
        var stats = PronunciationSessionStats.Build(
        [
            ScoredTurn(70, 90,
                ("think", [("θ", 20)]), ("three", [("θ", 25)]), ("thank", [("θ", 30)]), ("both", [("θ", 35)]), ("mouth", [("θ", 40)]),
                // /s/ weak 2 times out of 5: below the 50% line.
                ("cats", [("s", 30)]), ("books", [("s", 40)]), ("likes", [("s", 80)]), ("bus", [("s", 85)]), ("yes", [("s", 90)]))
        ])!;

        Assert.Empty(stats.WeakSounds);
    }

    [Fact]
    public void Build_WeightsTurnAveragesByWords()
    {
        var stats = PronunciationSessionStats.Build(
        [
            ScoredTurn(50, 40, ("yes", [("j", 50)])),
            ScoredTurn(90, 80, ("I", [("aɪ", 90)]), ("like", [("l", 90)]), ("it", [("ɪ", 90)]))
        ])!;

        Assert.Equal(80, stats.AverageScore); // (50 x 1 + 90 x 3) / 4, not (50 + 90) / 2
        Assert.Equal(70, stats.AverageFluency);
    }

    [Fact]
    public void ToMistakes_UsesStablePerSoundTagForDeduplication()
    {
        var stats = new AiSessionPronunciationDto(70, 80, 2, [new AiWeakSoundDto("θ", 41, 3, ["bath", "think"])]);

        var mistake = Assert.Single(PronunciationSessionStats.ToMistakes(stats));

        Assert.Equal("Pronunciation", mistake.MistakeType);
        Assert.Equal("pronunciation:/θ/", mistake.GrammarRuleTag);
        Assert.Equal("bath, think", mistake.OriginalExcerpt);
        Assert.Contains("/θ/", mistake.Explanation);
    }
}

[Collection(Helix.UnitTests.TestSupport.AiCallCompletionCollection.Name)]
public class CompleteAiPracticeSessionPronunciationTests
{
    [Fact]
    public async Task Handle_WithGopScores_ReplacesLlmPronunciationMistakesAndReturnsStats()
    {
        var weakTurn = PronunciationSessionStatsTests.ScoredTurn(60, 85, PronunciationSessionStatsTests.WeakFinalS());

        var session = new AiPracticeSession
        {
            Id = 7,
            StudentId = 10,
            Status = "Active",
            ScenarioId = "s",
            ScenarioTitle = "Scenario",
            TargetSkillName = "Speaking",
            Turns =
            [
                new AiPracticeTurn { Id = 1, Role = "assistant", Content = "Hi!", CreatedAt = DateTimeOffset.UnixEpoch },
                new AiPracticeTurn
                {
                    Id = 2, Role = "user", Content = "Cats books likes bus yes", CreatedAt = DateTimeOffset.UnixEpoch.AddSeconds(1),
                    FeedbackJson = JsonSerializer.Serialize(weakTurn)
                }
            ]
        };

        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 14, 12, 0, 0, DateTimeKind.Utc));

        var ai = new Mock<IAiPersonalizationService>();
        ai.Setup(a => a.AnalyzeSessionSummaryAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GeminiSessionSummaryResult(75, 80, 70, "Good job!",
            [
                new GeminiExtractedMistake("Grammar", "I think three", "I think there are three", "Thiếu động từ", "missing-verb"),
                new GeminiExtractedMistake("Pronunciation", "think", "think", "LLM guess", "th-sound")
            ]));

        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto([], [], null, null, [], null));

        var queue = new Mock<IPronunciationScoringQueue>();
        var handler = new CompleteAiPracticeSessionCommandHandler(
            context.Object, currentUser.Object, clock.Object, ai.Object, sender.Object, queue.Object);

        var summary = await handler.Handle(new CompleteAiPracticeSessionCommand(7), CancellationToken.None);

        queue.Verify(q => q.WaitForSessionAsync(7, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()), Times.Once);

        Assert.NotNull(summary.Pronunciation);
        Assert.Equal(60, summary.Pronunciation!.AverageScore);
        Assert.Equal("s", Assert.Single(summary.Pronunciation.WeakSounds).Phone);

        Assert.Equal(["missing-verb", "pronunciation:/s/"], summary.NewMistakes.Select(m => m.GrammarRuleTag));
        Assert.DoesNotContain(summary.NewMistakes, m => m.GrammarRuleTag == "th-sound");

        // Pronunciation (60) and fluency (85) come from GOP (not Gemini's 75/80);
        // grammar (70) comes from Gemini's accuracyScore; no goals.
        Assert.Equal(85, summary.FluencyScore);
        Assert.Equal(70, summary.AccuracyScore);
        Assert.Null(summary.GoalsScore);
        Assert.Equal(70, summary.OverallScore); // (60 x 0.3 + 85 x 0.2 + 70 x 0.3) / 0.8 = 70
        Assert.Equal(summary.OverallScore, session.OverallScore);

        // Stored summary carries the GOP mistake and the frozen pronunciation part, so history views show them.
        var stored = JsonSerializer.Deserialize<GeminiSessionSummaryResult>(session.SummaryFeedbackJson!)!;
        Assert.Contains(stored.ExtractedMistakes, m => m.GrammarRuleTag == "pronunciation:/s/");
        Assert.Equal(60, stored.Pronunciation!.AverageScore);
    }

    [Fact]
    public async Task Handle_ScoreArrivesDuringSummary_LogsOriginalCoverageOnce()
    {
        var scored = PronunciationSessionStatsTests.ScoredTurn(70, 80);
        var uncertain = scored with { PronunciationScores = scored.PronunciationScores! with { Reliability = "uncertain" } };
        var session = SessionWithUserTurns(("one", scored), ("two", uncertain), ("A12_FAKE_TRANSCRIPT", null));
        var ai = SummaryAi();
        ai.Setup(a => a.AnalyzeSessionSummaryAsync(It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<IReadOnlyList<(string, string, AiTurnFeedbackDto?)>>(), It.IsAny<CancellationToken>()))
            .Callback(() => session.Turns.Last().FeedbackJson = JsonSerializer.Serialize(scored))
            .ReturnsAsync(new GeminiSessionSummaryResult(75, 80, 70, "Good job!", []));
        var log = new Mock<ILogger<CompleteAiPracticeSessionCommandHandler>>();
        var handler = CreateHandler(session, ai, log.Object);

        var summary = await handler.Handle(new CompleteAiPracticeSessionCommand(7), CancellationToken.None);
        var reopened = await handler.Handle(new CompleteAiPracticeSessionCommand(7), CancellationToken.None);

        Assert.Equal(1, summary.Pronunciation!.ScoredTurns);
        Assert.Equal(1, reopened.Pronunciation!.ScoredTurns);
        var entry = Assert.Single(log.Invocations, i => i.Method.Name == "Log");
        Assert.DoesNotContain("A12_FAKE_TRANSCRIPT", entry.Arguments[2].ToString());
        var fields = ((IEnumerable<KeyValuePair<string, object?>>)entry.Arguments[2]).ToDictionary();
        Assert.Equal(7L, fields["SessionId"]);
        Assert.Equal(3, fields["UserTurns"]);
        Assert.Equal(2, fields["AssessedTurns"]);
        Assert.Equal(1, fields["ScoredTurns"]);
        Assert.Equal("4", fields["MissingTurnIds"]);
    }

    [Fact]
    public async Task Handle_WithoutGopScores_StillDropsLlmPronunciationGuesses()
    {
        var session = SessionWithUserTurns(("I think three", null));
        var ai = SummaryAi(
            new GeminiExtractedMistake("Grammar", "I think three", "I think there are three", "Thiếu động từ", "missing-verb"),
            new GeminiExtractedMistake("Pronunciation", "think", "think", "LLM guess", "th-sound"));

        var summary = await CreateHandler(session, ai).Handle(new CompleteAiPracticeSessionCommand(7), CancellationToken.None);

        Assert.Null(summary.Pronunciation);
        Assert.Equal(["missing-verb"], summary.NewMistakes.Select(m => m.GrammarRuleTag));
    }

    [Fact]
    public async Task Handle_OnlyUnheardTurns_IsAbandonedWithoutCallingAi()
    {
        var session = SessionWithUserTurns(("[No speech detected]", null), ("[No speech detected]", null));
        var ai = SummaryAi();

        var summary = await CreateHandler(session, ai).Handle(new CompleteAiPracticeSessionCommand(7), CancellationToken.None);

        Assert.True(summary.IsAbandoned);
        Assert.Equal("Abandoned", session.Status);
        ai.Verify(a => a.AnalyzeSessionSummaryAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>>(),
                It.IsAny<CancellationToken>()),
            Times.Never);
    }

    private static AiPracticeSession SessionWithUserTurns(params (string Content, AiTurnFeedbackDto? Feedback)[] userTurns) => new()
    {
        Id = 7,
        StudentId = 10,
        Status = "Active",
        ScenarioId = "s",
        ScenarioTitle = "Scenario",
        TargetSkillName = "Speaking",
        Turns = new[] { new AiPracticeTurn { Id = 1, Role = "assistant", Content = "Hi!", CreatedAt = DateTimeOffset.UnixEpoch } }
            .Concat(userTurns.Select((t, i) => new AiPracticeTurn
            {
                Id = 2 + i,
                Role = "user",
                Content = t.Content,
                CreatedAt = DateTimeOffset.UnixEpoch.AddSeconds(1 + i),
                FeedbackJson = t.Feedback is null ? null : JsonSerializer.Serialize(t.Feedback)
            }))
            .ToList()
    };

    private static Mock<IAiPersonalizationService> SummaryAi(params GeminiExtractedMistake[] mistakes)
    {
        var ai = new Mock<IAiPersonalizationService>();
        ai.Setup(a => a.AnalyzeSessionSummaryAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GeminiSessionSummaryResult(75, 80, 70, "Good job!", mistakes));
        return ai;
    }

    private static CompleteAiPracticeSessionCommandHandler CreateHandler(AiPracticeSession session, Mock<IAiPersonalizationService> ai,
        ILogger<CompleteAiPracticeSessionCommandHandler>? logger = null)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 14, 12, 0, 0, DateTimeKind.Utc));

        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto([], [], null, null, [], null));

        return new CompleteAiPracticeSessionCommandHandler(
            context.Object, currentUser.Object, clock.Object, ai.Object, sender.Object, new Mock<IPronunciationScoringQueue>().Object, logger);
    }
}
