using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SubmitFixItAttempt;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class SubmitFixItAttemptCommandHandlerTests
{
    private const string GrammarId = "m-grammar";
    private const string SoundId = "m-sound";

    /// <summary>The attempt time (Vietnam: 19:00 on 14 Nov) and the day before it.</summary>
    private static readonly DateTimeOffset Now = new(2026, 11, 14, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Yesterday = Now.AddDays(-1);

    private static StudentAiMemory Memory(string mistakeStatus = "New", int consecutive = 0, DateTimeOffset? lastCorrect = null) => new()
    {
        StudentId = 10,
        LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload
        {
            RecordedMistakes =
            [
                new AiRecordedMistakeItem
                {
                    Id = GrammarId, MistakeType = "Grammar", OriginalExcerpt = "I go to the market",
                    CorrectedExcerpt = "I went to the market", GrammarRuleTag = "past_simple", Explanation = "use went",
                    MasteryStatus = mistakeStatus, ConsecutiveCorrectCount = consecutive, LastCorrectAt = lastCorrect
                },
                new AiRecordedMistakeItem
                {
                    Id = SoundId, MistakeType = "Pronunciation", OriginalExcerpt = "think, three",
                    CorrectedExcerpt = "/θ/ trong: think, three", GrammarRuleTag = "pronunciation:/θ/", Explanation = "Âm /θ/ chưa chuẩn",
                    MasteryStatus = mistakeStatus, ConsecutiveCorrectCount = consecutive, LastCorrectAt = lastCorrect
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
        Create(StudentAiMemory memory, PronunciationAssessmentResult? result, PronunciationAssessmentResult? originalResult = null,
            List<StudentLearningEvidence>? ledger = null, AiPracticeSession? session = null)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory> { memory }.BuildMockDbSet().Object);
        if (session is not null)
            context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        if (ledger is not null)
        {
            context.Setup(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(ledger).Object);
            context.Setup(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        }
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
        var gop = new Mock<IPronunciationAssessmentService>();
        gop.Setup(g => g.AssessAsync(It.IsAny<byte[]>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(result);
        if (originalResult is not null)
        {
            gop.Setup(g => g.AssessAsync(It.IsAny<byte[]>(), It.IsAny<string>(), It.IsAny<string>(), "I go to the market", It.IsAny<CancellationToken>()))
                .ReturnsAsync(originalResult);
        }
        return (new SubmitFixItAttemptCommandHandler(context.Object, user.Object, clock.Object, gop.Object), gop, context, memory);
    }

    private static SubmitFixItAttemptCommand Attempt(string id, int number) =>
        new(id, number, new MemoryStream(Encoding.UTF8.GetBytes("audio")), "a.webm", "audio/webm", 5);

    private static AiRecordedMistakeItem Stored(StudentAiMemory memory, string id) =>
        JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson!)!.RecordedMistakes.Single(m => m.Id == id);

    [Fact]
    public async Task GrammarItem_IsScoredAgainstBothWordings_AndPassCountsAsPracticeOnly()
    {
        var (handler, gop, context, memory) = Create(Memory(), Gop("I went to the market", 88));

        var result = await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), "a.webm", "audio/webm", "I went to the market", It.IsAny<CancellationToken>()));
        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), "a.webm", "audio/webm", "I go to the market", It.IsAny<CancellationToken>()));
        Assert.True(result.Passed);
        Assert.False(result.SaidOriginal);
        Assert.True(result.IsFinal);
        Assert.Equal("I went to the market", result.TargetText);
        Assert.Equal(5, result.Words.Count);
        // The acoustic check cannot hear a missing -ed: grammar is mastered through the quiz workout.
        var stored = Stored(memory, GrammarId);
        Assert.Equal("New", stored.MasteryStatus);
        Assert.Equal(0, stored.ConsecutiveCorrectCount);
        Assert.Equal(1, stored.PracticeCount);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GrammarItem_RecordingThatFitsTheOldWordingBetter_FailsAsRepeatedMistake()
    {
        var (handler, _, _, _) = Create(Memory(), Gop("I went to the market", 85), originalResult: Gop("I go to the market", 93));

        var result = await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        Assert.True(result.SaidOriginal);
        Assert.False(result.Passed);
        Assert.False(result.IsFinal);
    }

    [Fact]
    public async Task SoundItem_CorrectOnTheDayAfterACorrectResult_MastersAndClearsTheWeakness()
    {
        var (handler, _, _, memory) = Create(Memory("Reviewing", consecutive: 1, lastCorrect: Yesterday), Gop("think, three, thank, mouth", 90));

        var result = await handler.Handle(Attempt(SoundId, 1), CancellationToken.None);

        Assert.Equal("Mastered", result.MasteryStatus);
        var payload = JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson!)!;
        Assert.Equal(["past_simple: use went"], MistakeMastery.ActiveWeaknesses(payload.RecordedMistakes, Now));
    }

    [Fact]
    public async Task SoundItem_SecondCorrectOnTheSameDay_DoesNotMasterYet()
    {
        var (handler, _, _, memory) = Create(Memory("Reviewing", consecutive: 1, lastCorrect: Now.AddMinutes(-5)), Gop("think, three, thank, mouth", 90));

        var result = await handler.Handle(Attempt(SoundId, 1), CancellationToken.None);

        Assert.Equal("Reviewing", result.MasteryStatus);
        var stored = Stored(memory, SoundId);
        Assert.Equal(1, stored.ConsecutiveCorrectCount);
        Assert.Equal(1, stored.CorrectCount);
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
    public async Task SoundItem_FailedLastAttempt_RecordsOneMiss()
    {
        var (handler, _, _, memory) = Create(Memory("Reviewing", consecutive: 1), Gop("think, three, thank, mouth", 55));

        var result = await handler.Handle(Attempt(SoundId, 3), CancellationToken.None);

        Assert.True(result.IsFinal);
        Assert.Equal(0, Stored(memory, SoundId).ConsecutiveCorrectCount);
    }

    // A sound drill is measured by the pronunciation service: its end is a right or wrong answer for Pronunciation, tagged with the sound.
    [Fact]
    public async Task SoundItem_PassedDrill_WritesAPronunciationRowTaggedWithTheSound()
    {
        var ledger = new List<StudentLearningEvidence>();
        var (handler, _, _, memory) = Create(Memory(), Gop("think, three, thank, mouth", 90), ledger: ledger);

        await handler.Handle(Attempt(SoundId, 2), CancellationToken.None);

        var row = Assert.Single(ledger);
        Assert.Equal((EvidenceSources.FixIt, $"fixit:{SoundId}:{Now.UtcTicks}", CompanionSkills.Pronunciation, "sound./θ/"),
            (row.Source, row.SourceRef, row.Skill, row.DetailTag));
        Assert.Equal(("Provisional", 1m, 0.4m, Now), (row.Finality, row.ScoreRatio!.Value, row.Weight, row.OccurredAt));
        Assert.Contains("\"attempts\":2", row.DetailJson);
        Assert.Contains("\"ledgerRows\":1", memory.SkillMasteryJson);
    }

    [Fact]
    public async Task SoundItem_FailedLastAttempt_WritesAMiss()
    {
        var ledger = new List<StudentLearningEvidence>();
        var (handler, _, _, _) = Create(Memory(), Gop("think, three, thank, mouth", 55), ledger: ledger);

        await handler.Handle(Attempt(SoundId, 3), CancellationToken.None);

        Assert.Equal(0m, Assert.Single(ledger).ScoreRatio);
    }

    // Retries inside one drill are not several answers: only its end is recorded.
    [Fact]
    public async Task SoundItem_FailedEarlyAttempt_WritesNothing()
    {
        var ledger = new List<StudentLearningEvidence>();
        var (handler, _, _, _) = Create(Memory(), Gop("think, three, thank, mouth", 55), ledger: ledger);

        await handler.Handle(Attempt(SoundId, 1), CancellationToken.None);

        Assert.Empty(ledger);
    }

    // The acoustic check cannot hear grammar, so a sentence drill moves no score; it is still practice, and makes a study day.
    [Fact]
    public async Task GrammarItem_WritesAnEngagementRowOnly()
    {
        var ledger = new List<StudentLearningEvidence>();
        var (handler, _, _, _) = Create(Memory(), Gop("I went to the market", 88), ledger: ledger);

        await handler.Handle(Attempt(GrammarId, 1), CancellationToken.None);

        var row = Assert.Single(ledger);
        Assert.Equal((EvidenceSources.FixIt, CompanionSkills.Grammar, "Engagement"), (row.Source, row.Skill, row.Finality));
        Assert.Equal(((decimal?)null, 0m, (string?)null), (row.ScoreRatio, row.Weight, row.DetailTag));
    }

    [Fact]
    public async Task GrammarItem_FailedLastAttempt_KeepsTheStreak()
    {
        var (handler, _, _, memory) = Create(Memory("Reviewing", consecutive: 1), Gop("I went to the market", 55));

        var result = await handler.Handle(Attempt(GrammarId, 3), CancellationToken.None);

        Assert.True(result.IsFinal);
        Assert.Equal(1, Stored(memory, GrammarId).ConsecutiveCorrectCount);
        Assert.Equal(1, Stored(memory, GrammarId).PracticeCount);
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

    /// <summary>A finished call whose report found one past-tense sentence, other than the one the memory shows for the topic now.</summary>
    private static AiPracticeSession CallWithItsOwnSentence(long owner = 10) => new()
    {
        Id = 5, StudentId = owner, Status = "Completed", CreatedAt = Yesterday, CompletedAt = Yesterday,
        SummaryFeedbackJson = JsonSerializer.Serialize(new GeminiSessionSummaryResult(80, 80, 80, "Nice",
            [new GeminiExtractedMistake("Grammar", "I eat bread yesterday", "I ate bread yesterday", "use ate", "past-simple", "grammar.past")])),
    };

    // An item of a call's report: the drill scores the sentence of that call (not the topic's latest one), and the practice goes to the
    // topic's mistake in memory.
    [Fact]
    public async Task ItemOfACallsReport_IsScoredOnThatCallsSentence_AndCountsForTheTopicsMistake()
    {
        var itemId = $"{GrammarId}~5~0";
        var (handler, gop, _, memory) = Create(Memory(), Gop("I ate bread yesterday", 88), session: CallWithItsOwnSentence());

        var result = await handler.Handle(Attempt(itemId, 1), CancellationToken.None);

        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), "a.webm", "audio/webm", "I ate bread yesterday", It.IsAny<CancellationToken>()));
        gop.Verify(g => g.AssessAsync(It.IsAny<byte[]>(), "a.webm", "audio/webm", "I eat bread yesterday", It.IsAny<CancellationToken>()));
        Assert.Equal((itemId, "I ate bread yesterday"), (result.MistakeId, result.TargetText));
        Assert.Equal(1, Stored(memory, GrammarId).PracticeCount);
    }

    [Fact]
    public async Task ItemOfAnotherStudentsCall_IsNotFound()
    {
        var (handler, _, _, _) = Create(Memory(), Gop("x", 90), session: CallWithItsOwnSentence(owner: 11));
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(Attempt($"{GrammarId}~5~0", 1), CancellationToken.None));
    }

    [Fact]
    public async Task UnknownMistake_IsNotFound()
    {
        var (handler, _, _, _) = Create(Memory(), Gop("x", 90));
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(Attempt("missing", 1), CancellationToken.None));
    }
}
