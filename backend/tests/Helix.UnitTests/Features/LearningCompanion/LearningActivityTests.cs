using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>The one way a graded activity records what it showed: its rows commit with the activity's own save, then the state is rebuilt.</summary>
public class LearningActivityTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 8, 0, 0, TimeSpan.Zero);
    private const long Student = 7;

    private sealed class Fixture
    {
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<StudentAiMemory> Memories { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();

        /// <summary>How many ledger rows existed each time the activity's own save ran.</summary>
        public List<int> RowsAtSave { get; } = [];

        public Fixture(bool schema = true)
        {
            Context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
            Context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(Memories).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public Task<LearningActivityOutcome> Record(params LearningEvidenceDraft[] evidence) =>
            LearningActivity.RecordAsync(Context.Object, Student, evidence, _ =>
            {
                RowsAtSave.Add(Ledger.Count);
                return Task.CompletedTask;
            }, Now, CancellationToken.None);
    }

    private static LearningEvidenceDraft Row(string key = "workout:set-1:Grammar", long student = Student, int answered = 4, int correct = 3) =>
        LearningActivity.Practice(student, EvidenceSources.Workout, "workout:set-1", CompanionSkills.Grammar, answered, correct, Now, key,
            new { answered, correct });

    [Fact]
    public async Task RecordAsync_NewRow_IsSavedWithTheActivity_ThenTheStateIsRebuilt()
    {
        var f = new Fixture();

        var outcome = await f.Record(Row());

        Assert.Equal(new LearningActivityOutcome(1, LearningStateOutcome.Written), outcome);
        Assert.Equal([1], f.RowsAtSave); // the row was already in the unit of work the activity saved
        Assert.Contains("\"ledgerRows\":1", Assert.Single(f.Memories).SkillMasteryJson);
    }

    [Fact]
    public async Task RecordAsync_RowAlreadyRecorded_SavesTheActivityButRebuildsNothing()
    {
        var f = new Fixture();
        await f.Record(Row());
        f.Memories.Clear();

        var outcome = await f.Record(Row());

        Assert.Equal(new LearningActivityOutcome(0, null), outcome);
        Assert.Single(f.Ledger);
        Assert.Equal(2, f.RowsAtSave.Count);
        Assert.Empty(f.Memories);
    }

    [Fact]
    public async Task RecordAsync_WithoutTheLedgerTable_StillSavesTheActivity()
    {
        var f = new Fixture(schema: false);

        var outcome = await f.Record(Row());

        Assert.Equal(new LearningActivityOutcome(0, null), outcome);
        Assert.Equal([0], f.RowsAtSave);
        Assert.Empty(f.Ledger);
    }

    [Fact]
    public async Task RecordAsync_AFailedSave_RebuildsNothing()
    {
        var f = new Fixture();

        await Assert.ThrowsAsync<InvalidOperationException>(() => LearningActivity.RecordAsync(f.Context.Object, Student, [Row()],
            _ => throw new InvalidOperationException("save failed"), Now, CancellationToken.None));

        Assert.Empty(f.Memories);
    }

    [Fact]
    public async Task RecordAsync_ARowOfAnotherStudent_IsAProgrammingError()
    {
        var f = new Fixture();

        await Assert.ThrowsAsync<ArgumentException>(() => f.Record(Row(student: 99)));
        Assert.Empty(f.RowsAtSave);
    }

    [Fact]
    public void Practice_EnoughAnswers_IsScoredAtThePolicyWeight()
    {
        var draft = Row(answered: 3, correct: 2);

        Assert.Equal((EvidenceFinality.Provisional, 2m / 3m), (draft.Finality, draft.ScoreRatio!.Value));
        Assert.Equal(0.4m, CompanionEvidencePolicy.Default.WeightFor(EvidenceSources.Workout, draft.Finality));
        Assert.Equal(0.4m, CompanionEvidencePolicy.Default.WeightFor(EvidenceSources.ListeningQuiz, EvidenceFinality.Provisional));
    }

    [Fact]
    public void Practice_FewerAnswersThanTheMinimum_OnlyShowsTheStudentPractised()
    {
        var draft = Row(answered: CompanionEvidencePolicy.Default.MinScoredAnswers - 1, correct: 2);

        Assert.Equal((EvidenceFinality.Engagement, (decimal?)null), (draft.Finality, draft.ScoreRatio));
        Assert.Contains("\"answered\":2", draft.DetailJson);
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(3, 4)]
    [InlineData(3, -1)]
    public void Practice_ImpossibleCounts_AreAProgrammingError(int answered, int correct)
    {
        Assert.Throws<ArgumentException>(() => Row(answered: answered, correct: correct));
    }
}
