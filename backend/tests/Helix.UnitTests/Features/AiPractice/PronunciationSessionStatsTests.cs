using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using MediatR;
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

    [Fact]
    public void Build_AveragesScoresAndReportsOnlySoundsWeakMoreThanOnce()
    {
        var stats = PronunciationSessionStats.Build(
        [
            ScoredTurn(70, 90,
                ("think", [("θ", 30), ("ɪ", 90), ("ŋ", 85), ("k", 95)]),
                ("three", [("θ", 45), ("ɹ", 88), ("iː", 92)])),
            ScoredTurn(90, 80,
                ("thanks", [("θ", 70), ("æ", 90), ("ŋ", 88), ("k", 92), ("s", 50)]),
                ("bath", [("b", 95), ("æ", 92), ("θ", 20)])),
            null
        ])!;

        Assert.Equal(80, stats.AverageScore);
        Assert.Equal(85, stats.AverageFluency);
        Assert.Equal(2, stats.ScoredTurns);

        var sound = Assert.Single(stats.WeakSounds); // /s/ was weak only once: not reported
        Assert.Equal("θ", sound.Phone);
        Assert.Equal(3, sound.WeakCount);
        Assert.Equal(41, sound.AverageScore); // (30 + 45 + 70 + 20) / 4
        Assert.Equal(["bath", "think", "three"], sound.ExampleWords); // worst first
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

public class CompleteAiPracticeSessionPronunciationTests
{
    [Fact]
    public async Task Handle_WithGopScores_ReplacesLlmPronunciationMistakesAndReturnsStats()
    {
        var weakTurn = PronunciationSessionStatsTests.ScoredTurn(60, 85,
            ("think", [("θ", 30), ("ɪ", 90)]),
            ("three", [("θ", 40), ("iː", 90)]));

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
                    Id = 2, Role = "user", Content = "I think three", CreatedAt = DateTimeOffset.UnixEpoch.AddSeconds(1),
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
            .ReturnsAsync(new StudentAiContextSummaryDto("B1", "Intermediate", [], [], null, null, [], null));

        var queue = new Mock<IPronunciationScoringQueue>();
        var handler = new CompleteAiPracticeSessionCommandHandler(
            context.Object, currentUser.Object, clock.Object, ai.Object, sender.Object, queue.Object);

        var summary = await handler.Handle(new CompleteAiPracticeSessionCommand(7), CancellationToken.None);

        queue.Verify(q => q.WaitForSessionAsync(7, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()), Times.Once);

        Assert.NotNull(summary.Pronunciation);
        Assert.Equal(60, summary.Pronunciation!.AverageScore);
        Assert.Equal("θ", Assert.Single(summary.Pronunciation.WeakSounds).Phone);

        Assert.Equal(["missing-verb", "pronunciation:/θ/"], summary.NewMistakes.Select(m => m.GrammarRuleTag));
        Assert.DoesNotContain(summary.NewMistakes, m => m.GrammarRuleTag == "th-sound");

        // Stored summary carries the GOP mistake too, so history views show it.
        var stored = JsonSerializer.Deserialize<GeminiSessionSummaryResult>(session.SummaryFeedbackJson!)!;
        Assert.Contains(stored.ExtractedMistakes, m => m.GrammarRuleTag == "pronunciation:/θ/");
    }
}
