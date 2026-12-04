using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>What the service's quality gate verdict does to a turn and to the session scores.</summary>
public class PronunciationQualityGateTests
{
    private static PronunciationAssessmentResult Assessment(string? reliability = null, string? verdict = null) =>
        new("I like cats", 82, 77, 100, 3.9, 2.1,
            [new PronunciationWordResult("I", 90, "correct", [new PronunciationPhoneResult("aɪ", 90, "correct")]),
             new PronunciationWordResult("LIKE", 80, "fair", [new PronunciationPhoneResult("l", 80, "fair")])],
            reliability ?? PronunciationReliability.Unverified, verdict);

    private static AiTurnFeedbackDto Turn() => new(0, null, null);

    private static AiTurnFeedbackDto ScoredTurn(string reliability) =>
        PronunciationSessionStatsTests.ScoredTurn(20, 10, ("dog", [("d", 10)])) with
        {
            PronunciationScores = new AiPronunciationScoresDto(20, 10, 100, 3.5, 2.0, "x", Reliability: reliability)
        };

    [Fact]
    public void Merge_ResultWithoutAVerdict_StaysUnverified()
    {
        // The gate is off, the service is older, or the reference was not a transcript (Fix it): scored as before.
        var merged = PronunciationFeedbackMerger.Merge(Turn(), Assessment());

        Assert.Equal(82, merged.PronunciationScores!.OverallScore);
        Assert.Equal(PronunciationReliability.Unverified, merged.PronunciationScores.Reliability);
    }

    [Theory]
    [InlineData(PronunciationReliability.Reliable)]
    [InlineData(PronunciationReliability.Uncertain)]
    public void Merge_KeepsTheScoresAndTheVerdict(string reliability)
    {
        var merged = PronunciationFeedbackMerger.Merge(Turn(), Assessment(reliability));

        Assert.Equal(reliability, merged.PronunciationScores!.Reliability);
        Assert.Equal(82, merged.PronunciationScores.OverallScore);
        Assert.NotEmpty(merged.Words!);
    }

    [Fact]
    public void Merge_UnknownVerdict_IsTreatedAsUnverified()
    {
        var merged = PronunciationFeedbackMerger.Merge(Turn(), Assessment("something-new"));

        Assert.Equal(PronunciationReliability.Unverified, merged.PronunciationScores!.Reliability);
    }

    [Fact]
    public void Stats_IgnoreUncertainTurnsOnly()
    {
        var stats = PronunciationSessionStats.Build(
        [
            PronunciationSessionStatsTests.ScoredTurn(80, 70, ("cat", [("k", 90)])),
            ScoredTurn(PronunciationReliability.Reliable) with { PronunciationScores = new AiPronunciationScoresDto(60, 50, 100, 3.5, 2.0, "x", Reliability: PronunciationReliability.Reliable) },
            ScoredTurn(PronunciationReliability.Uncertain)
        ])!;

        Assert.Equal(2, stats.ScoredTurns); // the unverified and the reliable one
        Assert.Equal(70, stats.AverageScore); // (80 + 60) / 2: the uncertain 20 does not count
    }

    [Fact]
    public void Stats_OnlyUncertainTurns_GiveNoScore()
    {
        Assert.Null(PronunciationSessionStats.Build([ScoredTurn(PronunciationReliability.Uncertain)]));
    }
}
