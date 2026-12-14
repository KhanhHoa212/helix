using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class SpeakingProgressionTests
{
    private const long StudentId = 7;
    private static readonly DateTimeOffset Start = new(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);

    private sealed class Fixture
    {
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        private long _next = 1;
        private int _minutes;

        public Fixture(bool schema = true)
        {
            Context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
            Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
        }

        /// <summary>Ends one call. <paramref name="valid"/> false leaves out the pronunciation scores, as a call whose audio was not scored.</summary>
        public Task<SpeakingLevelProgressDto?> Finish(int overall, string level = "A1", bool valid = true, long? sessionId = null, int vietnamese = 0, int flagged = 0,
            int voice = 4, int typed = 0, int scored = 4)
        {
            // voice: turns spoken into the microphone; typed: text messages; scored: how many voice turns got a GOP score.
            var session = new AiPracticeSession
            {
                Id = sessionId ?? _next++,
                StudentId = StudentId,
                CefrLevel = level,
                Turns = Enumerable.Range(0, voice).Select(i => new AiPracticeTurn { Role = "user", Content = $"I like turn {i}", AudioStorageKey = $"audio/{i}" })
                    .Concat(Enumerable.Range(0, typed).Select(i => new AiPracticeTurn { Role = "user", Content = $"I typed {i}" })).ToList(),
            };
            var scores = new SessionScores(overall, overall, overall, overall, overall, GrammarCheckedTurns: 3, GrammarCleanTurns: 3);
            var pronunciation = valid ? new AiSessionPronunciationDto(overall, overall, scored, []) : null;
            var feedback = new List<AiTurnFeedbackDto?>();
            feedback.AddRange(Enumerable.Range(0, vietnamese).Select(_ => new AiTurnFeedbackDto(0, null, null, DetectedLanguage: "vi")));
            feedback.AddRange(Enumerable.Range(0, flagged).Select(_ => new AiTurnFeedbackDto(0, null, null, Inappropriate: true)));
            return SpeakingProgression.AssessAsync(Context.Object, session, scores, pronunciation, feedback, Start.AddMinutes(_minutes++), CancellationToken.None);
        }

        public StudentLearningEvidence[] Levels => Ledger.Where(e => e.Source == EvidenceSources.SpeakingAssessment).ToArray();

        /// <summary>The calls' own rows (Speaking), without the Grammar and Pronunciation parts a valid call also adds.</summary>
        public StudentLearningEvidence[] Calls =>
            Ledger.Where(e => e.Source == EvidenceSources.SpeakingSession && e.Skill == CompanionSkills.Speaking).ToArray();

        public void SeedLevel(string band) => Ledger.Add(new StudentLearningEvidence
        {
            StudentId = StudentId, Source = EvidenceSources.SpeakingAssessment, SourceRef = "x", Skill = CompanionSkills.Speaking,
            Finality = "Final", Weight = 1m, ScoreRatio = 0.8m, CefrBand = band, OccurredAt = Start.AddDays(-1), IdempotencyKey = $"seed:{band}",
        });
    }

    [Fact]
    public async Task Level_WithNoEvidence_IsA1()
    {
        var f = new Fixture();
        Assert.Equal("A1", await SpeakingProgression.LevelAsync(f.Context.Object, StudentId, CancellationToken.None));
    }

    [Fact]
    public async Task Level_WhenTheLedgerDoesNotExistYet_IsA1()
    {
        var f = new Fixture(schema: false);
        Assert.Equal("A1", await SpeakingProgression.LevelAsync(f.Context.Object, StudentId, CancellationToken.None));
        Assert.Null(await f.Finish(90));
        Assert.Empty(f.Ledger);
    }

    [Fact]
    public async Task Level_IsTheHighestLevelRowInTheLedger()
    {
        var f = new Fixture();
        f.SeedLevel("A1");
        f.SeedLevel("B1");
        f.SeedLevel("A2");
        Assert.Equal("B1", await SpeakingProgression.LevelAsync(f.Context.Object, StudentId, CancellationToken.None));
    }

    [Fact]
    public async Task FirstValidCall_RecordsTheCallAndMarksSpeakingAsMeasuredAtA1()
    {
        var f = new Fixture();

        var progress = await f.Finish(80);

        Assert.Equal(new SpeakingLevelProgressDto("A1", false, 1, 80), progress);
        var call = Assert.Single(f.Calls);
        Assert.Equal("Provisional", call.Finality);
        Assert.Equal(0.8m, call.ScoreRatio);
        var level = Assert.Single(f.Levels);
        Assert.Equal("A1", level.CefrBand);
        Assert.Equal("Final", level.Finality);
    }

    [Fact]
    public async Task ThreeGoodCalls_MoveTheStudentUpAtTheThirdWithoutAFourth()
    {
        var f = new Fixture();

        await f.Finish(80);
        await f.Finish(85);
        var third = await f.Finish(90);

        Assert.Equal(new SpeakingLevelProgressDto("A2", true, 3, 85), third);
        Assert.Contains(f.Levels, e => e.CefrBand == "A2");
        Assert.Equal("A2", await SpeakingProgression.LevelAsync(f.Context.Object, StudentId, CancellationToken.None));
    }

    [Theory]
    [InlineData(new[] { 65, 80, 85 }, true)]   // average 76.7, lowest 65
    [InlineData(new[] { 59, 100, 100 }, false)] // one call under 60 blocks it whatever the others scored
    [InlineData(new[] { 70, 70, 70 }, false)]   // average under 75
    public async Task ThreeCalls_MoveUpOnlyWhenTheAverageAndTheFloorAreMet(int[] scores, bool promoted)
    {
        var f = new Fixture();
        SpeakingLevelProgressDto? last = null;
        foreach (var score in scores) last = await f.Finish(score);

        Assert.Equal(promoted, last!.Promoted);
        Assert.Equal(promoted, f.Levels.Any(e => e.CefrBand == "A2"));
    }

    [Fact]
    public async Task OnlyTheLastThreeCallsCount()
    {
        var f = new Fixture();
        await f.Finish(59);
        await f.Finish(80);
        Assert.False((await f.Finish(80))!.Promoted);

        var fourth = await f.Finish(80);

        Assert.True(fourth!.Promoted);
        Assert.Equal(80, fourth.AverageScore);
    }

    [Fact]
    public async Task ACallWhoseAudioWasNotScored_IsEngagementAndNeverCounts()
    {
        var f = new Fixture();

        var progress = await f.Finish(95, valid: false);

        Assert.Equal(new SpeakingLevelProgressDto("A1", false, 0, null), progress);
        var call = Assert.Single(f.Ledger);
        Assert.Equal("Engagement", call.Finality);
        Assert.Null(call.ScoreRatio);
        Assert.Empty(f.Levels);
    }

    [Fact]
    public async Task SomeVietnamese_DoesNotCostTheCall_ButAMostlyVietnameseCallDoesNotCount()
    {
        var f = new Fixture();

        Assert.Equal(1, (await f.Finish(80, vietnamese: 2))!.ValidSessions);   // 2 of 4 heard turns: still counts
        Assert.Equal(1, (await f.Finish(80, vietnamese: 3))!.ValidSessions);   // 3 of 4: left out, count stays
        Assert.Single(f.Ledger, e => e.Finality == "Engagement");
    }

    [Fact]
    public async Task OneInappropriateRemark_IsForgiven_ButRepeatedOnesLeaveTheCallOut()
    {
        var f = new Fixture();

        Assert.Equal(1, (await f.Finish(80, flagged: 1))!.ValidSessions);
        Assert.Equal(1, (await f.Finish(80, flagged: 2))!.ValidSessions);
    }

    [Theory]
    [InlineData(16, 0, 8, true)]   // exactly half of the voice turns were scored
    [InlineData(16, 0, 7, false)]  // under half: the score stands for too little of the call
    [InlineData(16, 0, 3, false)]  // 3 scored turns used to be enough whatever the length
    [InlineData(6, 10, 3, true)]   // typed messages are not attempts at speaking: 3 of 6 voice turns
    [InlineData(4, 0, 2, false)]   // fewer than 3 scored turns never counts
    public async Task TheScoredTurnsMustStandForAtLeastHalfOfTheVoiceTurns(int voice, int typed, int scored, bool counts)
    {
        var f = new Fixture();

        var progress = await f.Finish(80, voice: voice, typed: typed, scored: scored);

        Assert.Equal(counts ? 1 : 0, progress!.ValidSessions);
        Assert.Equal(counts, f.Ledger.Any(e => e.Source == EvidenceSources.SpeakingSession && e.Finality == "Provisional"));
    }

    [Fact]
    public async Task VietnameseTurns_AreLeftOutOfTheCoverageCount()
    {
        var f = new Fixture();
        var session = new AiPracticeSession
        {
            Id = 900, StudentId = StudentId, CefrLevel = "A1",
            Turns = Enumerable.Range(0, 8).Select(i => new AiPracticeTurn
            {
                Role = "user", Content = $"I like turn {i}", AudioStorageKey = $"audio/{i}",
                // 4 turns are Vietnamese (left out of the count); 4 are English and 3 of them were scored.
                FeedbackJson = System.Text.Json.JsonSerializer.Serialize(new AiTurnFeedbackDto(0, null, null, DetectedLanguage: i < 4 ? "vi" : "en")),
            }).ToList(),
        };
        var scores = new SessionScores(80, 80, 80, 80, 80, GrammarCheckedTurns: 3, GrammarCleanTurns: 3);
        var vietnamese = Enumerable.Range(0, 4).Select(_ => (AiTurnFeedbackDto?)new AiTurnFeedbackDto(0, null, null, DetectedLanguage: "vi")).ToList();

        var progress = await SpeakingProgression.AssessAsync(
            f.Context.Object, session, scores, new AiSessionPronunciationDto(80, 80, 3, []), vietnamese, Start, CancellationToken.None);

        Assert.Equal(1, progress!.ValidSessions); // 3 of the 4 English voice turns, and the Vietnamese turns are exactly half of the call
    }

    [Fact]
    public async Task ACallThatBeganAtAnOlderLevel_IsKeptButDoesNotCountTowardTheNewOne()
    {
        var f = new Fixture();
        await f.Finish(80);
        await f.Finish(85);
        await f.Finish(90); // now A2

        var late = await f.Finish(95, level: "A1");

        Assert.Equal(new SpeakingLevelProgressDto("A2", false, 0, null), late);
        Assert.Equal(4, f.Calls.Length);
    }

    [Fact]
    public async Task AtTheTopLevel_NothingMovesUp()
    {
        var f = new Fixture();
        f.SeedLevel("C2");
        await f.Finish(95, level: "C2");
        await f.Finish(95, level: "C2");

        var third = await f.Finish(95, level: "C2");

        Assert.False(third!.Promoted);
        Assert.Equal("C2", third.Level);
        Assert.Single(f.Levels);
    }

    [Fact]
    public async Task TheSameCallJudgedTwice_IsRecordedOnce()
    {
        var f = new Fixture();

        await f.Finish(80, sessionId: 42);
        await f.Finish(80, sessionId: 42);

        Assert.Single(f.Calls);
        Assert.Equal(3, f.Ledger.Count(e => e.Source == EvidenceSources.SpeakingSession)); // the call and its two parts, once
    }

    // A valid call measured the student's grammar and pronunciation too (decision D2): two estimates that set no level.
    [Fact]
    public async Task AValidCall_AlsoRecordsItsGrammarAndPronunciationParts()
    {
        var f = new Fixture();

        await f.Finish(80, sessionId: 51);

        var grammar = Assert.Single(f.Ledger, e => e.Skill == CompanionSkills.Grammar);
        Assert.Equal((EvidenceSources.SpeakingSession, "51", "speaking:51:Grammar"), (grammar.Source, grammar.SourceRef, grammar.IdempotencyKey));
        Assert.Equal(("Provisional", 0.8m, 0.3m), (grammar.Finality, grammar.ScoreRatio!.Value, grammar.Weight));
        Assert.Null(grammar.CefrBand);
        Assert.Contains("\"checkedTurns\":3", grammar.DetailJson);
        var sound = Assert.Single(f.Ledger, e => e.Skill == CompanionSkills.Pronunciation);
        Assert.Equal(("Provisional", 0.8m, 0.6m, "speaking:51:Pronunciation"), (sound.Finality, sound.ScoreRatio!.Value, sound.Weight, sound.IdempotencyKey));
        Assert.Null(sound.CefrBand);
    }

    [Fact]
    public async Task ACallThatDoesNotCount_RecordsNoParts()
    {
        var f = new Fixture();

        await f.Finish(95, valid: false);
        await f.Finish(95, vietnamese: 3);

        Assert.DoesNotContain(f.Ledger, e => e.Skill != CompanionSkills.Speaking);
    }

    // The parts are other skills' evidence: they never count toward the speaking level.
    [Fact]
    public async Task TheParts_DoNotCountTowardTheSpeakingLevel()
    {
        var f = new Fixture();
        await f.Finish(80);
        await f.Finish(85);

        var third = await f.Finish(90);

        Assert.Equal(3, third!.ValidSessions);
        Assert.Equal(6, f.Ledger.Count(e => e.Source == EvidenceSources.SpeakingSession && e.Skill != CompanionSkills.Speaking));
    }

    [Fact]
    public void Describe_StatesTheTaskForEachLevel_AndTreatsAnUnknownLevelAsA1()
    {
        Assert.StartsWith("A1.", SpeakingProgression.Describe(null));
        Assert.StartsWith("A1.", SpeakingProgression.Describe("nonsense"));
        Assert.StartsWith("B2.", SpeakingProgression.Describe("b2"));
        Assert.Equal(["A2", "B1", "B2", "C1", "C2"], new[] { "A1", "A2", "B1", "B2", "C1" }.Select(l => SpeakingProgression.Next(l)));
        Assert.Null(SpeakingProgression.Next("C2"));
    }

    [Fact]
    public async Task TheStudentsLock_IsHeldUntilItIsReleased()
    {
        var first = await SpeakingProgression.EnterAsync(StudentId, CancellationToken.None);
        var second = SpeakingProgression.EnterAsync(StudentId, CancellationToken.None);

        await Task.Delay(50);
        Assert.False(second.IsCompleted);

        first.Release();
        (await second.WaitAsync(TimeSpan.FromSeconds(2))).Release();
    }
}
