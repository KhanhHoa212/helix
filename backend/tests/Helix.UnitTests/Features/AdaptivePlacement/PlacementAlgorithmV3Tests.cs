using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.UnitTests.Features.AdaptivePlacement;

/// <summary>What changes around the policy, the algorithm version and the evidence when a test runs under v3.</summary>
public class PlacementAlgorithmV3Tests
{
    private static readonly string[] AllLevels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
    private static PlacementPolicyInput V2Policy => new("A2", AllLevels, 24, 40, 8, 30, 1, 4, 75, 50, 3);
    private static PlacementPolicyInput V3Policy => V2Policy with { Estimator = PlacementEstimatorSettings.Default };
    private static readonly Dictionary<string, int> SkillIds = new() { ["Grammar"] = 1, ["Vocabulary"] = 2, ["Reading"] = 3 };

    // ---- algorithm versions

    [Theory]
    [InlineData("adaptive-placement-rule-v1", AlgorithmKind.V1, false)]
    [InlineData("adaptive-placement-rule-v2", AlgorithmKind.V2, true)]
    [InlineData("adaptive-placement-rule-v3", AlgorithmKind.V3, true)]
    public void KindOf_NamesTheThreeAlgorithms_AndSaysWhichServeOneQuestionAtATime(string version, AlgorithmKind kind, bool perItem)
    {
        Assert.Equal(kind, KindOf(version));
        Assert.Equal(perItem, IsPerItem(version));
        Assert.Contains(version, SupportedAlgorithms);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("adaptive-placement-rule-v9")]
    public void KindOf_RefusesAnAlgorithmItDoesNotKnow(string? version)
    {
        var error = Assert.Throws<ConflictException>(() => KindOf(version));

        Assert.Equal("ADAPTIVE_POLICY_UNSUPPORTED", error.Code);
    }

    [Fact]
    public void OnlyV2AndV3CanBePublished_V1IsOnlyRead() =>
        Assert.Equal(["adaptive-placement-rule-v2", "adaptive-placement-rule-v3"], PublishableAlgorithms);

    // ---- the policy snapshot

    [Fact]
    public void ASnapshotOfAV2Policy_IsExactlyWhatItAlwaysWas()
    {
        using var document = JsonDocument.Parse(Snapshot(V2Policy, SkillIds));

        Assert.Equal(2, document.RootElement.GetProperty("schemaVersion").GetInt32());
        Assert.False(document.RootElement.GetProperty("routing").TryGetProperty("estimator", out _));
    }

    [Fact]
    public void ASnapshotOfAV3Policy_CarriesTheEstimatorSettings()
    {
        using var document = JsonDocument.Parse(Snapshot(V3Policy, SkillIds));
        var estimator = document.RootElement.GetProperty("routing").GetProperty("estimator");

        Assert.Equal(3, document.RootElement.GetProperty("schemaVersion").GetInt32());
        Assert.Equal(0.55, estimator.GetProperty("stopSd").GetDouble());
        Assert.Equal(0.03, estimator.GetProperty("slip").GetDouble());
    }

    [Fact]
    public void AV3Policy_SurvivesTheTripThroughASnapshot()
    {
        var policy = V3Policy with { Estimator = PlacementEstimatorSettings.Default with { StopSd = 0.6, Slip = 0.05 } };

        var back = FromSnapshot(Snapshot(policy, SkillIds));

        Assert.Equal(policy.Estimator, back.Estimator);
        Assert.Equal(policy.StartingLevel, back.StartingLevel);
        Assert.Equal(policy.MaximumItems, back.MaximumItems);
    }

    [Fact]
    public void AV2Policy_ComesBackWithoutEstimatorSettings() =>
        Assert.Null(FromSnapshot(Snapshot(V2Policy, SkillIds)).Estimator);

    [Fact]
    public void EstimatorSettingsMissingFromASnapshot_FallBackToTheirDefaults()
    {
        // A snapshot written with only some of the settings: the rest are the defaults, never zero.
        var json = Snapshot(V2Policy, SkillIds).Replace("\"minimumItemsPerBand\":3", "\"minimumItemsPerBand\":3,\"estimator\":{\"stopSd\":0.7}");

        var policy = FromSnapshot(json);

        Assert.Equal(0.7, policy.Estimator!.StopSd);
        Assert.Equal(PlacementEstimatorSettings.Default.Slope, policy.Estimator.Slope);
        Assert.Equal(PlacementEstimatorSettings.Default.Slip, policy.Estimator.Slip);
    }

    [Fact]
    public void ASnapshotWithEstimatorSettingsOutOfRange_IsRefused()
    {
        var bad = V3Policy with { Estimator = PlacementEstimatorSettings.Default with { Slip = 0.9 } };

        var error = Assert.Throws<ConflictException>(() => Require(bad));

        Assert.Equal("ADAPTIVE_POLICY_INVALID", error.Code);
    }

    [Fact]
    public void ForAlgorithm_GivesV3ItsSettingsAndTakesThemAwayFromV2()
    {
        Assert.Equal(PlacementEstimatorSettings.Default, ForAlgorithm(V2Policy, AlgorithmV3).Estimator);
        Assert.Null(ForAlgorithm(V3Policy, Algorithm).Estimator);
        var tuned = V3Policy with { Estimator = PlacementEstimatorSettings.Default with { StopSd = 0.6 } };
        Assert.Equal(0.6, ForAlgorithm(tuned, AlgorithmV3).Estimator!.StopSd);
    }

    [Fact]
    public void TwoPoliciesThatDifferOnlyInTheirEstimator_AreNotEquivalent()
    {
        var other = V3Policy with { Estimator = PlacementEstimatorSettings.Default with { StopSd = 0.6 } };

        Assert.True(Equivalent(V3Policy, V3Policy with { AllowedLevels = AllLevels.Reverse().ToArray() }));
        Assert.False(Equivalent(V3Policy, other));
        Assert.False(Equivalent(V2Policy, V3Policy));
    }

    // ---- the evidence of a v3 result

    private static PlacementBandEvidence Band(string level, int count, decimal earned, decimal maximum) => new(level, count, earned, maximum);

    private static PlacementSkillEvidence Skill(string code, int count, decimal earned, decimal maximum, string? level, double? sd,
        params PlacementBandEvidence[] bands) =>
        new(SkillIds[code], code, count, earned, maximum, level, bands, sd is null ? null : 3.0, sd);

    private static AdaptivePlacementResult V3Result(params PlacementSkillEvidence[] skills) =>
        new(7, 9, new DateTimeOffset(2026, 11, 18, 9, 0, 0, TimeSpan.Zero), "Completed", "StableEvidence", "Provisional", "B1", 10, 12,
            AlgorithmV3, skills, 0, null, 0);

    private static IReadOnlyList<LearningEvidenceDraft> Map(params PlacementSkillEvidence[] skills) =>
        PlacementEvidenceMapper.Map(V3Result(skills), V3Policy, 9);

    [Fact]
    public void ASkillKnownCloselyEnough_IsAMeasurementWithItsLevel()
    {
        var draft = Assert.Single(Map(Skill("Grammar", 12, 10, 12, "B2", 0.5,
            Band("A2", 2, 2, 2), Band("B1", 4, 4, 4), Band("B2", 4, 3, 4), Band("C1", 2, 1, 2))));

        Assert.Equal(EvidenceFinality.Final, draft.Finality);
        Assert.Equal("B2", draft.CefrBand);
        Assert.False(draft.NeedsRecheck);
        // Near the level (B1, B2 and C1): 8 right of 10.
        Assert.Equal(0.8m, draft.ScoreRatio);
        Assert.Equal("placement:7:Grammar", draft.IdempotencyKey);
    }

    [Fact]
    public void ASkillStillUncertain_IsOnlyAnEstimate_WithNoLevel_FlaggedForAnotherMeasurement()
    {
        var draft = Assert.Single(Map(Skill("Reading", 12, 7, 12, "B1", 1.1, Band("A2", 6, 5, 6), Band("B1", 6, 2, 6))));

        Assert.Equal(EvidenceFinality.Provisional, draft.Finality);
        Assert.Null(draft.CefrBand);
        Assert.True(draft.NeedsRecheck);
    }

    [Fact]
    public void TheCertaintyThreshold_IsTheSettingsFinalSd()
    {
        var at = Map(Skill("Grammar", 12, 10, 12, "B2", 0.8, Band("B2", 12, 10, 12)));
        var above = Map(Skill("Grammar", 12, 10, 12, "B2", 0.81, Band("B2", 12, 10, 12)));

        Assert.Equal(EvidenceFinality.Final, Assert.Single(at).Finality);
        Assert.Equal(EvidenceFinality.Provisional, Assert.Single(above).Finality);
    }

    [Fact]
    public void ASkillWithTooFewQuestions_OnlyShowsTheStudentTookPart()
    {
        var draft = Assert.Single(Map(Skill("Vocabulary", 5, 5, 5, null, 1.4, Band("A2", 5, 5, 5))));

        Assert.Equal(EvidenceFinality.Engagement, draft.Finality);
        Assert.Null(draft.ScoreRatio);
    }

    [Fact]
    public void WhenFewerThanThreeQuestionsAreNearTheLevel_TheWholeSkillIsScored()
    {
        // Level C1, but only two questions at B2 to C2: the score is the whole skill's, 9 of 12.
        var draft = Assert.Single(Map(Skill("Grammar", 12, 9, 12, "C1", 0.5, Band("A2", 5, 5, 5), Band("B1", 5, 4, 5), Band("C1", 2, 0, 2))));

        Assert.Equal(0.75m, draft.ScoreRatio);
    }

    [Fact]
    public void ADetailOfAV3Skill_SaysHowSureTheEstimateWas_AndAV2DetailDoesNot()
    {
        var v3 = Assert.Single(Map(Skill("Grammar", 12, 10, 12, "B2", 0.5, Band("B2", 12, 10, 12))));
        var v2Result = V3Result() with { MethodVersion = Algorithm };
        var v2 = Assert.Single(PlacementEvidenceMapper.Map(
            v2Result with { Skills = [new PlacementSkillEvidence(1, "Grammar", 12, 10, 12, "B2", [Band("B2", 12, 10, 12)])] }, V2Policy, 9));

        using var v3Detail = JsonDocument.Parse(v3.DetailJson!);
        using var v2Detail = JsonDocument.Parse(v2.DetailJson!);

        Assert.Equal("B2", v3Detail.RootElement.GetProperty("level").GetString());
        Assert.Equal(0.5, v3Detail.RootElement.GetProperty("sd").GetDouble());
        Assert.False(v2Detail.RootElement.TryGetProperty("sd", out _));
        Assert.False(v2Detail.RootElement.TryGetProperty("level", out _));
    }

    [Fact]
    public void EveryRowAV3ResultProduces_IsOneTheLedgerAccepts()
    {
        var drafts = Map(
            Skill("Grammar", 12, 10, 12, "B2", 0.5, Band("B2", 12, 10, 12)),
            Skill("Vocabulary", 12, 6, 12, "B1", 1.2, Band("B1", 12, 6, 12)),
            Skill("Reading", 5, 5, 5, null, 1.4, Band("A2", 5, 5, 5)));

        foreach (var draft in drafts)
            LearningEvidenceRecorder.ToRow(draft, draft.OccurredAt, CompanionEvidencePolicy.Default);
        Assert.Equal([1.0m, 0.5m, 0m], drafts.Select(d => CompanionEvidencePolicy.Default.WeightFor(d.Source, d.Finality)!.Value));
    }
}
