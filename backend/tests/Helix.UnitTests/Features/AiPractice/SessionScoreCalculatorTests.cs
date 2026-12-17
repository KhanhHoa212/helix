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

[Collection(Helix.UnitTests.TestSupport.AiCallCompletionCollection.Name)]
public class SessionScoreCalculatorTests
{
    private static (string, AiTurnFeedbackDto?) Turn(string said, string? corrected = null, string language = "en", string? unclear = null) =>
        (said, new AiTurnFeedbackDto(0, null, corrected, DetectedLanguage: language, UnclearPhrase: unclear));

    private static List<AiCallPlan.ObjectiveState> Goals(params bool[] done) =>
        done.Select((d, i) => new AiCallPlan.ObjectiveState { Text = $"goal {i}", Completed = d }).ToList();

    [Fact]
    public void Grammar_UsesGeminiScoreClampedTo0To100_WhenStudentSpokeEnglish()
    {
        var scores = SessionScoreCalculator.Compute(
            null,
            [
                Turn("Yes please"),
                Turn("I want go to the restaurant", "I want to go to the restaurant"),
                ("I would like a latte please", new AiTurnFeedbackDto(0, null, null, UsedHint: true))
            ],
            [],
            geminiGrammarScore: 82);

        Assert.Equal(3, scores.GrammarCheckedTurns);
        Assert.Equal(82, scores.Grammar);
        Assert.Equal(82, scores.Overall);
    }

    [Theory]
    [InlineData(-10, 0)]
    [InlineData(125, 100)]
    public void Grammar_ClampsOutOfRangeGeminiScores(int raw, int expected)
    {
        var scores = SessionScoreCalculator.Compute(null, [Turn("Hello there")], [], geminiGrammarScore: raw);

        Assert.Equal(expected, scores.Grammar);
    }

    [Fact]
    public void Grammar_IsNullBeforeGeminiEvaluates_EvenWhenEnglishTurnsExist()
    {
        var scores = SessionScoreCalculator.Compute(null, [Turn("I would like a latte please")], []);

        Assert.Equal(1, scores.GrammarCheckedTurns);
        Assert.Null(scores.Grammar);
    }

    [Fact]
    public void Grammar_LeavesOutVietnameseInappropriateAndUnheardTurns()
    {
        var flagged = ("You are a stupid robot", new AiTurnFeedbackDto(0, null, "You are a nice robot", Inappropriate: true));

        var scores = SessionScoreCalculator.Compute(
            null,
            [
                Turn("Cho tôi một ly cà phê", "Can I have a coffee", "vi"),
                flagged,
                (AiCallPlan.NoSpeechTranscript, new AiTurnFeedbackDto(0, null, null))
            ],
            [],
            geminiGrammarScore: 85);

        Assert.Equal(0, scores.GrammarCheckedTurns);
        Assert.Null(scores.Grammar);
        Assert.Equal(0, scores.Overall);
    }

    [Fact]
    public void Overall_IsTheWeightedMeanOfTheMeasuredPartsAndGeminiGrammar()
    {
        var pronunciation = new AiSessionPronunciationDto(AverageScore: 70, AverageFluency: 60, ScoredTurns: 4, WeakSounds: []);

        var scores = SessionScoreCalculator.Compute(
            pronunciation,
            [Turn("I would like a latte please"), Turn("She live in Hanoi", "She lives in Hanoi")],
            Goals(true, true, false, false),
            geminiGrammarScore: 50);

        Assert.Equal(70, scores.Pronunciation);
        Assert.Equal(60, scores.Fluency);
        Assert.Equal(50, scores.Grammar);
        Assert.Equal(50, scores.Goals);
        Assert.Equal(58, scores.Overall); // 70 x 0.3 + 60 x 0.2 + 50 x 0.3 + 50 x 0.2 = 58
    }

    [Fact]
    public void Overall_LeavesOutPartsThatWereNotMeasured()
    {
        // No acoustic scores (pronunciation-service down) and no goals: overall is Gemini's grammar score alone.
        var scores = SessionScoreCalculator.Compute(null, [Turn("I would like a latte please")], [], geminiGrammarScore: 88);

        Assert.Null(scores.Pronunciation);
        Assert.Null(scores.Fluency);
        Assert.Null(scores.Goals);
        Assert.Equal(88, scores.Grammar);
        Assert.Equal(88, scores.Overall);
    }

    [Fact]
    public void SummaryPrompt_GetsTheMeasuredNumbers_AndSaysWhatWasNotMeasured()
    {
        var scores = new SessionScores(Overall: 70, Pronunciation: 70, Fluency: null, Grammar: null, Goals: null,
            GrammarCheckedTurns: 4, GrammarCleanTurns: 0);

        var text = Helix.Infrastructure.Services.GeminiPersonalizationService.DescribeMeasuredScores(scores);

        Assert.Contains("Clear pronunciation: 70/100", text);
        Assert.Contains("Speaking fluency: not measured", text);
        Assert.Contains("Goals reached: not measured", text);
        Assert.DoesNotContain("Grammar:", text);
    }

    [Fact]
    public void SummaryWithAccuracyScore_FromGemini_Deserializes()
    {
        var result = JsonSerializer.Deserialize<GeminiSessionSummaryResult>(
            """{"accuracyScore":84,"encouragingFeedback":"Bạn nói rất tự tin!","extractedMistakes":[]}""",
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;

        Assert.Equal(84, result.AccuracyScore);
        Assert.Equal("Bạn nói rất tự tin!", result.EncouragingFeedback);
        Assert.Equal(0, result.OverallScore);
        Assert.Null(result.FluencyScore);
        Assert.False(result.ScoresMeasured);
    }

    [Fact]
    public void Overall_IsZeroWhenNothingCouldBeMeasured()
    {
        var scores = SessionScoreCalculator.Compute(null, [Turn("Cho tôi một ly cà phê", null, "vi")], []);

        Assert.Equal(0, scores.Overall);
        Assert.Null(scores.Grammar);
    }

    [Fact]
    public async Task CompletingACall_UsesGeminiAccuracyScoreForGrammarAndOverall()
    {
        var session = new AiPracticeSession
        {
            Id = 99,
            StudentId = 10,
            Status = "Active",
            ScenarioId = "cafe-order",
            ScenarioTitle = "Ordering at a Cafe",
            AiRole = "Barista",
            CefrLevel = "A2",
            TargetSkillName = "Speaking",
            ObjectivesJson = AiCallPlan.SerializeObjectives([new AiCallPlan.ObjectiveState { Text = "Order a drink", Completed = true }]),
            Turns =
            [
                new AiPracticeTurn { Id = 1, Role = "assistant", Content = "Hi, what would you like?", CreatedAt = DateTimeOffset.UnixEpoch },
                new AiPracticeTurn
                {
                    Id = 2,
                    Role = "user",
                    Content = "I want iced coffee",
                    CreatedAt = DateTimeOffset.UnixEpoch.AddSeconds(1),
                    FeedbackJson = JsonSerializer.Serialize(new AiTurnFeedbackDto(
                        80,
                        null,
                        "I would like an iced coffee.",
                        DetectedLanguage: "en",
                        PronunciationScores: new AiPronunciationScoresDto(80, 70, 90, 3.0, 2.0, "I want iced coffee"),
                        UsedHint: true))
                }
            ]
        };

        var ai = new Mock<IAiPersonalizationService>();
        AiRoleplayPromptContext? sent = null;
        ai.Setup(a => a.AnalyzeSessionSummaryAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>>(),
                It.IsAny<CancellationToken>()))
            .Callback<AiRoleplayPromptContext, IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>, CancellationToken>((c, _, _) => sent = c)
            .ReturnsAsync(new GeminiSessionSummaryResult(0, null, 85, "Bạn giao tiếp rất tốt!", []));

        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>().BuildMockDbSet().Object);
        context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(false);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 12, 16, 12, 0, 0, DateTimeKind.Utc));
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto([], [], null, null, [], null));

        var handler = new CompleteAiPracticeSessionCommandHandler(
            context.Object, currentUser.Object, clock.Object, ai.Object, sender.Object, new Mock<IPronunciationScoringQueue>().Object);

        var summary = await handler.Handle(new CompleteAiPracticeSessionCommand(session.Id), CancellationToken.None);

        Assert.Equal(85, summary.AccuracyScore);
        Assert.Equal(80, summary.Pronunciation!.AverageScore);
        Assert.Equal(70, summary.FluencyScore);
        Assert.Equal(100, summary.GoalsScore);
        // 80*0.30 + 70*0.20 + 85*0.30 + 100*0.20 = 24 + 14 + 25.5 + 20 = 83.5 -> 84
        Assert.Equal(84, summary.OverallScore);
        Assert.Equal(84, session.OverallScore);
        Assert.NotNull(sent!.MeasuredScores);
        Assert.Equal(1, sent.MeasuredScores!.GrammarCheckedTurns);
        Assert.Null(sent.MeasuredScores.Grammar);
    }
}
