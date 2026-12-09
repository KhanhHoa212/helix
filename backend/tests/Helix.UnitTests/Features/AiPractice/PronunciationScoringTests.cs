using System.Diagnostics;
using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ApplyPronunciationScore;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class ApplyPronunciationScoreCommandHandlerTests
{
    private static PronunciationAssessmentResult CoffeeAssessment() => new(
        TargetText: "I'd like a coffee, please.",
        OverallScore: 74.6,
        FluencyScore: 88.2,
        CompletenessScore: 100,
        SpeechRateSps: 3.456,
        DurationSeconds: 2.1,
        Words:
        [
            new("I'D", 95, "correct", [new("aɪ", 95, "correct"), new("d", 95, "correct")]),
            new("LIKE", 90, "correct", [new("l", 90, "correct"), new("aɪ", 90, "correct"), new("k", 90, "correct")]),
            new("A", 88, "correct", [new("ə", 88, "correct")]),
            new("COFFEE", 52.4, "poor", [new("k", 90, "correct"), new("ɑː", 70, "fair"), new("f", 80, "correct"), new("i", 30, "poor")]),
            new("PLEASE", 61, "fair", [new("p", 90, "correct"), new("l", 80, "correct"), new("iː", 75, "correct"), new("z", 20, "poor")])
        ]);

    private static (ApplyPronunciationScoreCommandHandler Handler, Mock<IApplicationDbContext> Context) CreateHandler(params AiPracticeTurn[] turns)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeTurns).Returns(turns.ToList().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return (new ApplyPronunciationScoreCommandHandler(context.Object), context);
    }

    [Fact]
    public void Merge_TurnScoreBecomesTheMeasuredGopScore()
    {
        // Gemini no longer guesses a score; an older stored guess is replaced by the measurement.
        var merged = Helix.Application.Features.AiPractice.Common.PronunciationFeedbackMerger.Merge(
            new AiTurnFeedbackDto(Score: 92, GrammarNote: null, CorrectedSentence: null),
            CoffeeAssessment());

        Assert.Equal(75, merged.Score);
        Assert.Equal(75, merged.PronunciationScores!.OverallScore);
    }

    [Fact]
    public async Task Handle_MergesGopScoresIntoStoredFeedback_ReplacingOldWordScores()
    {
        var turn = new AiPracticeTurn
        {
            Id = 42,
            Role = "user",
            Content = "I'd like a coffee, please.",
            FeedbackJson = JsonSerializer.Serialize(new AiTurnFeedbackDto(
                78, "Good grammar.", null,
                Words: [new("coffee", 90, "good", "old LLM note", "/ˈkɒfi/")]))
        };
        var (handler, context) = CreateHandler(turn);

        var applied = await handler.Handle(new ApplyPronunciationScoreCommand(42, CoffeeAssessment()), CancellationToken.None);

        Assert.True(applied);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);

        var feedback = JsonSerializer.Deserialize<AiTurnFeedbackDto>(turn.FeedbackJson!)!;
        Assert.Equal(75, feedback.Score); // an old Gemini guess is replaced by the measured score
        Assert.Equal("Good grammar.", feedback.GrammarNote);
        Assert.Equal(75, feedback.PronunciationScores!.OverallScore);
        Assert.Equal(88, feedback.PronunciationScores.FluencyScore);

        var words = feedback.Words!;
        Assert.Equal(["I'd", "like", "a", "coffee", "please"], words.Select(w => w.Word));
        Assert.Equal("good", words[0].Status);
        Assert.Null(words[0].Issue);

        var coffee = words[3];
        Assert.Equal(52, coffee.Score);
        Assert.Equal("bad", coffee.Status);
        // /i/ is not a sound the scorer is reliable on for Vietnamese speakers: no sound is named.
        Assert.Null(coffee.Issue);
        Assert.Equal("/kɑːfi/", coffee.TargetIpa);
        Assert.Equal(4, coffee.Phones!.Count);

        var please = words[4];
        Assert.Equal("warning", please.Status);
        Assert.Equal("Âm /z/ trong từ này chưa rõ.", please.Issue);
    }

    [Fact]
    public async Task Handle_UnknownTurn_ReturnsFalseWithoutSaving()
    {
        var (handler, context) = CreateHandler();

        var applied = await handler.Handle(new ApplyPronunciationScoreCommand(999, CoffeeAssessment()), CancellationToken.None);

        Assert.False(applied);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}

public class PronunciationScoringQueueTests
{
    private static PronunciationScoringQueue NewQueue(TestClock? clock = null) =>
        new(PronunciationServiceCircuitTests.Create(clock ?? new TestClock()), NullLogger<PronunciationScoringQueue>.Instance);

    [Fact]
    public async Task Enqueue_WhileServiceIsPaused_SkipsJobSoReportDoesNotWait()
    {
        var clock = new TestClock();
        var circuit = PronunciationServiceCircuitTests.Create(clock);
        var queue = new PronunciationScoringQueue(circuit, NullLogger<PronunciationScoringQueue>.Instance);
        circuit.RecordFailure("down");

        queue.Enqueue(Job(1, 10));

        Assert.False(queue.Reader.TryRead(out _));
        await queue.WaitForSessionAsync(1, TimeSpan.FromSeconds(5)).WaitAsync(TimeSpan.FromMilliseconds(500));

        clock.Now = clock.Now.AddSeconds(61); // pause over: the next turn is queued again (the probe)
        queue.Enqueue(Job(1, 11));
        Assert.True(queue.Reader.TryRead(out _));
    }

    private static PronunciationScoringJob Job(long sessionId, long turnId) =>
        new(sessionId, turnId, [1, 2, 3], "a.webm", "audio/webm", "hello");

    [Fact]
    public async Task WaitForSession_CompletesWhenAllJobsOfThatSessionAreDone()
    {
        var queue = NewQueue();
        var first = Job(1, 10);
        var second = Job(1, 11);
        var otherSession = Job(2, 20);
        queue.Enqueue(first);
        queue.Enqueue(second);
        queue.Enqueue(otherSession);

        var wait = queue.WaitForSessionAsync(1, TimeSpan.FromSeconds(5));
        Assert.False(wait.IsCompleted);

        queue.MarkDone(first);
        Assert.False(wait.IsCompleted);

        queue.MarkDone(second); // session 2 still pending, but it must not block session 1
        await wait.WaitAsync(TimeSpan.FromSeconds(1));
    }

    [Fact]
    public async Task WaitForSession_ReturnsAfterTimeoutWhenScoringHangs()
    {
        var queue = NewQueue();
        queue.Enqueue(Job(1, 10));

        // The point is that the wait ends by itself instead of hanging. A busy CI runner (thousands of
        // tests in parallel) can delay a 200 ms timer by seconds, so the upper bound is only a hang
        // guard, and the elapsed time comes from a monotonic clock.
        var elapsed = Stopwatch.StartNew();
        await queue.WaitForSessionAsync(1, TimeSpan.FromMilliseconds(200)).WaitAsync(TimeSpan.FromSeconds(30));
        elapsed.Stop();

        Assert.InRange(elapsed.Elapsed, TimeSpan.FromMilliseconds(150), TimeSpan.FromSeconds(30));
    }

    [Fact]
    public async Task WaitForSession_WithNothingQueued_ReturnsImmediately()
    {
        var queue = NewQueue();
        await queue.WaitForSessionAsync(123, TimeSpan.FromSeconds(5)).WaitAsync(TimeSpan.FromMilliseconds(500));
    }

    [Fact]
    public void Enqueue_WritesJobToChannelForTheWorker()
    {
        var queue = NewQueue();
        var job = Job(1, 10);
        queue.Enqueue(job);

        Assert.True(queue.Reader.TryRead(out var read));
        Assert.Same(job, read);
    }
}
