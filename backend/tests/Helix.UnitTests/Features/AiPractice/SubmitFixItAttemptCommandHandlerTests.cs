using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SubmitFixItAttempt;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class SubmitFixItAttemptCommandHandlerTests
{
    private const string GrammarId = "m-grammar";
    private const string SoundId = "m-sound";

    private static StudentAiMemory Memory(string mistakeStatus = "New", int consecutive = 0) => new()
    {
        StudentId = 10,
        LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload
        {
            ActiveWeaknesses = ["past_simple: use went"],
            RecordedMistakes =
            [
                new AiRecordedMistakeItem
                {
                    Id = GrammarId, MistakeType = "Grammar", OriginalExcerpt = "I go to the market",
                    CorrectedExcerpt = "I went to the market", GrammarRuleTag = "past_simple",
                    MasteryStatus = mistakeStatus, ConsecutiveCorrectCount = consecutive
                },
                new AiRecordedMistakeItem
                {
                    Id = SoundId, MistakeType = "Pronunciation", OriginalExcerpt = "think, three",
                    CorrectedExcerpt = "/θ/ trong: think, three", GrammarRuleTag = "pronunciation:/θ/"
                }
            ]
        })
    };

    private static PronunciationAssessmentResult Gop(string text, double overall, double completeness = 100) => new(
        text, overall, 90, completeness, 3.2, 1.8,
        text.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => new PronunciationWordResult(w.Trim(',').ToUpperInvariant(), overall, "correct", [new("t", overall, "correct")]))
            .ToList());

    private static (SubmitFixItAttemptCommandHandler Handler, Mock<IPronunciationAssessmentService> Gop, Mock<IApplicationDbContext> Context, StudentAiMemory Memory)
        Create(StudentAiMemory memory, PronunciationAssessmentResult? result)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory> { memory }.BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 14, 12, 0, 0, DateTimeKind.Utc));
        var gop = new Mock<IPronunciationAssessmentService>();
        gop.Setup(g => g.AssessAsync(It.IsAny<byte[]>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(result);
        return (new SubmitFixItAttemptCommandHandler(context.Object, user.Object, clock.Object, gop.Object), gop, context, memory);
    }

    private static SubmitFixItAttemptCommand Attempt(string id, int number) =>
        new(id, number, new MemoryStream(Encoding.UTF8.GetBytes("audio")), "a.webm", "audio/webm", 5);

    private static AiRecordedMistakeItem Stored(StudentAiMemory memory, string id) =>
        JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson!)!.RecordedMistakes.Single(m => m.Id == id);

    [Fact]
    public async Task GrammarItem_IsScoredAgainstTheCorrectedSentence_AndPassUpdatesMastery()
    {
        var (handler, gop, context, memory) = Create(Memory(), Gop("I went to the market", 88));

        var result = await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), "a.webm", "audio/webm", "I went to the market", It.IsAny<CancellationToken>()));
        Assert.True(result.Passed);
        Assert.True(result.IsFinal);
        Assert.Equal("I went to the market", result.TargetText);
        Assert.Equal(5, result.Words.Count);
        Assert.Equal("Reviewing", result.MasteryStatus);
        Assert.Equal(1, Stored(memory, GrammarId).ConsecutiveCorrectCount);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SecondCorrectInARow_MastersAndClearsTheActiveWeakness()
    {
        var (handler, _, _, memory) = Create(Memory("Reviewing", consecutive: 1), Gop("I went to the market", 90));

        var result = await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        Assert.Equal("Mastered", result.MasteryStatus);
        var payload = JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson!)!;
        Assert.Empty(payload.ActiveWeaknesses);
    }

    [Fact]
    public async Task FailedEarlyAttempt_DoesNotTouchMastery()
    {
        var (handler, _, context, memory) = Create(Memory("Reviewing", consecutive: 1), Gop("I went to the market", 55));

        var result = await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        Assert.False(result.Passed);
        Assert.False(result.IsFinal);
        Assert.Equal(1, Stored(memory, GrammarId).ConsecutiveCorrectCount);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task FailedLastAttempt_RecordsOneMiss()
    {
        var (handler, _, _, memory) = Create(Memory("Reviewing", consecutive: 1), Gop("I went to the market", 55));

        var result = await handler.Handle(Attempt(GrammarId, 3), CancellationToken.None);

        Assert.True(result.IsFinal);
        Assert.Equal(0, Stored(memory, GrammarId).ConsecutiveCorrectCount);
    }

    [Fact]
    public async Task SkippedWords_FailEvenWithGoodSounds()
    {
        var (handler, _, _, _) = Create(Memory(), Gop("I went to the market", 95, completeness: 60));

        var result = await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        Assert.False(result.Passed);
    }

    [Fact]
    public async Task SoundItem_PractisesTheBankDrillWords()
    {
        var (handler, gop, _, _) = Create(Memory(), Gop("think, three, thank, mouth", 80));

        await handler.Handle(Attempt(SoundId, 1), CancellationToken.None);

        // Scored against the minimal-pair bank drill words for /θ/.
        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), It.IsAny<string>(), It.IsAny<string>(), "think, three, thank, mouth", It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task ScoringUnavailable_ReturnsFriendlyConflict()
    {
        var (handler, _, _, _) = Create(Memory(), null);

        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(Attempt(GrammarId, 1), CancellationToken.None));

        Assert.Equal("PRONUNCIATION_UNAVAILABLE", ex.Code);
    }

    [Fact]
    public async Task UnknownMistake_IsNotFound()
    {
        var (handler, _, _, _) = Create(Memory(), Gop("x", 90));
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(Attempt("missing", 1), CancellationToken.None));
    }
}
