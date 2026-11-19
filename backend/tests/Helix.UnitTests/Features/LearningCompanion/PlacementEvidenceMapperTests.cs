using System.Text.Json;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>How a saved placement result becomes ledger rows: a level that held up is a Final measurement, a skill answered
/// enough but with no level is an estimate flagged for another measurement, too little is only participation.</summary>
public class PlacementEvidenceMapperTests
{
    private static readonly DateTimeOffset Done = new(2026, 11, 18, 9, 30, 0, TimeSpan.Zero);

    // Eight answers a skill make a skill measurable; three at a level make that level count.
    private static PlacementPolicyInput Policy =>
        new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);

    private static PlacementBandEvidence Band(string level, int count, decimal earned, decimal maximum) => new(level, count, earned, maximum);

    private static PlacementSkillEvidence Skill(string code, int count, decimal earned, decimal maximum, string? level, params PlacementBandEvidence[] bands) =>
        new(1, code, count, earned, maximum, level, bands);

    private static AdaptivePlacementResult Result(params PlacementSkillEvidence[] skills) =>
        new(42, 7, Done, "Completed", "StudentFinished", "Provisional", "B1", 10, 20, AdaptivePlacementPolicy.Algorithm, skills);

    private static IReadOnlyList<LearningEvidenceDraft> Map(params PlacementSkillEvidence[] skills) =>
        PlacementEvidenceMapper.Map(Result(skills), Policy, 7);

    [Fact]
    public void Map_ALevelThatHeldUp_IsFinalEvidenceAtThatLevelScoredAtThatLevel()
    {
        var draft = Assert.Single(Map(Skill("Grammar", 10, 7, 10, "B1", Band("A2", 4, 4, 4), Band("B1", 4, 3, 4), Band("B2", 2, 0, 2))));

        Assert.Equal(EvidenceFinality.Final, draft.Finality);
        Assert.Equal("B1", draft.CefrBand);
        Assert.Equal(0.75m, draft.ScoreRatio);
        Assert.False(draft.NeedsRecheck);
        Assert.Equal(EvidenceSources.Placement, draft.Source);
        Assert.Equal("placement:42:Grammar", draft.IdempotencyKey);
        Assert.Equal("42", draft.SourceRef);
        Assert.Equal(7, draft.StudentId);
        Assert.Equal(Done, draft.OccurredAt);
    }

    [Fact]
    public void Map_AnsweredEnoughButNoLevelHeldUp_IsAnEstimateWithAScoreFlaggedForAnotherMeasurement()
    {
        // Every answer wrong: nothing is lost, the score says where the student is weak, but no level is claimed.
        var draft = Assert.Single(Map(Skill("Vocabulary", 12, 1, 12, null, Band("A2", 4, 1, 4), Band("A1", 4, 0, 4), Band("B1", 4, 0, 4))));

        Assert.Equal(EvidenceFinality.Provisional, draft.Finality);
        Assert.Null(draft.CefrBand);
        Assert.True(draft.NeedsRecheck);
        // The lowest level tested properly (A1, four answers), not the level the student was routed to.
        Assert.Equal(0m, draft.ScoreRatio);
    }

    [Fact]
    public void Map_WhenNoLevelHasEnoughAnswers_ScoresTheWholeSkill()
    {
        var draft = Assert.Single(Map(Skill("Reading", 9, 3, 9, null, Band("A1", 2, 1, 2), Band("A2", 2, 1, 2), Band("B1", 2, 1, 2))));

        Assert.Equal(EvidenceFinality.Provisional, draft.Finality);
        Assert.Equal(Math.Round(3m / 9m, 4), Math.Round(draft.ScoreRatio!.Value, 4));
    }

    [Fact]
    public void Map_TooFewAnswersInASkill_OnlyShowsTheStudentTookPart()
    {
        var draft = Assert.Single(Map(Skill("Reading", 5, 5, 5, null, Band("A1", 5, 5, 5))));

        Assert.Equal(EvidenceFinality.Engagement, draft.Finality);
        Assert.Null(draft.ScoreRatio);
        Assert.Null(draft.CefrBand);
        Assert.False(draft.NeedsRecheck);
    }

    [Fact]
    public void Map_WhenNothingWasWorthPoints_IsParticipationNotAScore()
    {
        var draft = Assert.Single(Map(Skill("Grammar", 10, 0, 0, null, Band("A1", 10, 0, 0))));

        Assert.Equal(EvidenceFinality.Engagement, draft.Finality);
    }

    [Fact]
    public void Map_ASupportedLevelWithoutItsBand_FallsBackToAnEstimateInsteadOfInventingAScore()
    {
        var draft = Assert.Single(Map(Skill("Grammar", 10, 6, 10, "B1", Band("A2", 10, 6, 10))));

        Assert.Equal(EvidenceFinality.Provisional, draft.Finality);
        Assert.Null(draft.CefrBand);
    }

    [Fact]
    public void Map_SkipsSkillsWithNoAnswersAndSkillsTheCompanionDoesNotKnow()
    {
        var drafts = Map(
            Skill("Grammar", 0, 0, 0, null),
            Skill("Cooking", 10, 10, 10, "B1", Band("B1", 10, 10, 10)),
            Skill("Vocabulary", 10, 8, 10, "B1", Band("B1", 10, 8, 10)));

        Assert.Equal("Vocabulary", Assert.Single(drafts).Skill);
    }

    [Fact]
    public void Map_GivesEverySkillItsOwnKey_SoRecordingTwiceWritesOnce()
    {
        var drafts = Map(
            Skill("Grammar", 10, 8, 10, "B1", Band("B1", 10, 8, 10)),
            Skill("Vocabulary", 10, 8, 10, "B1", Band("B1", 10, 8, 10)),
            Skill("Reading", 10, 8, 10, "B1", Band("B1", 10, 8, 10)));

        Assert.Equal(["placement:42:Grammar", "placement:42:Vocabulary", "placement:42:Reading"], drafts.Select(d => d.IdempotencyKey));
        Assert.Equal(drafts.Count, drafts.Select(d => d.IdempotencyKey).Distinct().Count());
    }

    [Fact]
    public void Map_KeepsOnlyCountsInTheDetail()
    {
        var draft = Assert.Single(Map(Skill("Grammar", 10, 7, 10, "B1", Band("B1", 4, 3, 4), Band("A2", 6, 4, 6))));

        using var detail = JsonDocument.Parse(draft.DetailJson!);
        var root = detail.RootElement;
        Assert.Equal(10, root.GetProperty("answered").GetInt32());
        Assert.Equal("StudentFinished", root.GetProperty("completionReason").GetString());
        Assert.Equal(2, root.GetProperty("bands").GetArrayLength());
        Assert.Equal(["answered", "bands", "completionReason", "earned", "maximum"], root.EnumerateObject().Select(p => p.Name).Order());
    }

    [Fact]
    public void Map_EveryRowItBuildsIsOneTheLedgerAccepts()
    {
        var drafts = Map(
            Skill("Grammar", 10, 8, 10, "B1", Band("B1", 10, 8, 10)),
            Skill("Vocabulary", 12, 1, 12, null, Band("A1", 4, 0, 4)),
            Skill("Reading", 5, 5, 5, null, Band("A1", 5, 5, 5)));

        foreach (var draft in drafts)
        {
            var row = LearningEvidenceRecorder.ToRow(draft, Done, CompanionEvidencePolicy.Default);
            Assert.True(row.Weight >= 0m);
        }
        Assert.Equal([1.0m, 0.5m, 0m], drafts.Select(d => CompanionEvidencePolicy.Default.WeightFor(d.Source, d.Finality)!.Value));
    }
}
