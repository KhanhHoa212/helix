using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

public class LearningEvidenceRecorderTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 10, 0, 0, TimeSpan.Zero);

    private static (Mock<IApplicationDbContext> Context, List<StudentLearningEvidence> Ledger) Fixture(
        bool schema = true, params StudentLearningEvidence[] existing)
    {
        var ledger = existing.ToList();
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(ledger).Object);
        context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
        return (context, ledger);
    }

    private static LearningEvidenceDraft Draft(
        string source = EvidenceSources.Placement,
        EvidenceFinality finality = EvidenceFinality.Final,
        decimal? score = 0.75m,
        string? band = "B1",
        string skill = CompanionSkills.Grammar,
        string key = "placement:1:Grammar",
        string? detailJson = null,
        string? tag = null) =>
        new(7, source, "1", skill, finality, score, Now.AddMinutes(-5), key, tag, band, false, detailJson);

    [Fact]
    public async Task AddAsync_WithAFinalDraft_AddsARowWithThePolicyWeight()
    {
        var (context, ledger) = Fixture();

        var added = await LearningEvidenceRecorder.AddAsync(context.Object, Draft(), Now, CancellationToken.None);

        Assert.True(added);
        var row = Assert.Single(ledger);
        Assert.Equal(7, row.StudentId);
        Assert.Equal("Final", row.Finality);
        Assert.Equal(1.0m, row.Weight);
        Assert.Equal("B1", row.CefrBand);
        Assert.Equal(0.75m, row.ScoreRatio);
        Assert.Equal(Now, row.RecordedAt);
        Assert.Equal(Now.AddMinutes(-5), row.OccurredAt);
        Assert.Equal("{}", row.DetailJson);
    }

    [Theory]
    [InlineData(EvidenceSources.Placement, EvidenceFinality.Provisional, 0.5)]
    [InlineData(EvidenceSources.SelfStudy, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.ListeningQuiz, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.Placement, EvidenceFinality.Final, 1.0)]
    [InlineData(EvidenceSources.ClassExercise, EvidenceFinality.Provisional, 0.6)]
    public async Task AddAsync_UsesTheWeightTheSourceIsGiven(string source, EvidenceFinality finality, double weight)
    {
        var (context, ledger) = Fixture();

        await LearningEvidenceRecorder.AddAsync(context.Object, Draft(source, finality, 0.5m, null), Now, CancellationToken.None);

        Assert.Equal((decimal)weight, Assert.Single(ledger).Weight);
    }

    [Fact]
    public async Task AddAsync_ForEngagement_StoresNoScoreAndZeroWeight()
    {
        var (context, ledger) = Fixture();

        await LearningEvidenceRecorder.AddAsync(
            context.Object, Draft(EvidenceSources.Placement, EvidenceFinality.Engagement, null, null), Now, CancellationToken.None);

        var row = Assert.Single(ledger);
        Assert.Null(row.ScoreRatio);
        Assert.Equal(0m, row.Weight);
        Assert.Equal("Engagement", row.Finality);
    }

    [Fact]
    public async Task AddAsync_WhenTheKeyIsAlreadyInTheLedger_AddsNothing()
    {
        var earlier = new StudentLearningEvidence { StudentId = 7, IdempotencyKey = "placement:1:Grammar" };
        var (context, ledger) = Fixture(true, earlier);

        var added = await LearningEvidenceRecorder.AddAsync(context.Object, Draft(), Now, CancellationToken.None);

        Assert.False(added);
        Assert.Single(ledger);
    }

    [Fact]
    public async Task AddAsync_WhenTheLedgerDoesNotExistYet_AddsNothingAndNeverReadsIt()
    {
        var (context, ledger) = Fixture(schema: false);

        var added = await LearningEvidenceRecorder.AddAsync(context.Object, Draft(), Now, CancellationToken.None);

        Assert.False(added);
        Assert.Empty(ledger);
        context.VerifyGet(c => c.LearningEvidenceLedger, Times.Never);
    }

    [Fact]
    public async Task AddAsync_RoundsTheScoreToWhatTheColumnStores()
    {
        var (context, ledger) = Fixture();

        await LearningEvidenceRecorder.AddAsync(context.Object, Draft(score: 0.123456m), Now, CancellationToken.None);

        Assert.Equal(0.1235m, Assert.Single(ledger).ScoreRatio);
    }

    [Fact]
    public async Task AddAsync_KeepsTheDetailAndTrimsTheTag()
    {
        var (context, ledger) = Fixture();

        await LearningEvidenceRecorder.AddAsync(
            context.Object, Draft(detailJson: "{\"bands\":[]}", tag: "  First conditional "), Now, CancellationToken.None);

        var row = Assert.Single(ledger);
        Assert.Equal("{\"bands\":[]}", row.DetailJson);
        Assert.Equal("First conditional", row.DetailTag);
    }

    public static IEnumerable<object[]> InvalidDrafts()
    {
        yield return [Draft(EvidenceSources.SpeakingSession, EvidenceFinality.Final, 0.9m, null), "a speaking session can never be Final"];
        yield return [Draft(EvidenceSources.Placement, EvidenceFinality.Engagement, 0.5m, null), "engagement carries no score"];
        yield return [Draft(EvidenceSources.Placement, EvidenceFinality.Final, null, "B1"), "scored evidence needs a score"];
        yield return [Draft(score: 1.2m), "a score above 1"];
        yield return [Draft(score: -0.1m), "a negative score"];
        yield return [Draft(EvidenceSources.Placement, EvidenceFinality.Provisional, 0.5m, "B1"), "only Final evidence sets a level"];
        yield return [Draft(band: "Z9"), "an unknown level"];
        yield return [Draft(skill: "Cooking"), "an unknown skill"];
        yield return [Draft(key: " "), "an empty key"];
        yield return [Draft(source: "Unknown", finality: EvidenceFinality.Final), "a source the policy does not know"];
        yield return [Draft(detailJson: "[1,2]"), "detail must be an object"];
        yield return [Draft(detailJson: "{not json"), "detail must be valid JSON"];
    }

    [Theory]
    [MemberData(nameof(InvalidDrafts))]
    public async Task AddAsync_RejectsADraftTheDatabaseWouldRefuse(LearningEvidenceDraft draft, string reason)
    {
        var (context, ledger) = Fixture();

        var error = await Assert.ThrowsAnyAsync<Exception>(() =>
            LearningEvidenceRecorder.AddAsync(context.Object, draft, Now, CancellationToken.None));

        // A refusal on purpose, not an accident such as a null reference.
        Assert.True(error is ArgumentException or InvalidOperationException, $"{reason}: got {error.GetType().Name}");
        Assert.True(ledger.Count == 0, reason);
    }

    [Fact]
    public async Task AddAsync_RejectsAnInvalidDraftEvenBeforeTheLedgerExists()
    {
        // A programming error must show up the day the feature is written, not only after the migration is applied.
        var (context, _) = Fixture(schema: false);

        await Assert.ThrowsAsync<ArgumentException>(() =>
            LearningEvidenceRecorder.AddAsync(context.Object, Draft(skill: "Cooking"), Now, CancellationToken.None));
    }
}
