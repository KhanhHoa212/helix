using System.Text.Json;
using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>Reading back the skill state the ledger built: what the writer stores is what the reader returns.</summary>
public class LearningStateReaderTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 10, 0, 0, TimeSpan.Zero);

    private static LearningEvidence Row(string skill, EvidenceFinality finality, decimal? score, decimal weight, string? band, string source, double daysAgo, string reference) =>
        new(source, reference, skill, null, score, finality, weight, band, Now.AddDays(-daysAgo));

    /// <summary>The JSON exactly as the writer would store it for these rows.</summary>
    private static (CompanionState Written, string Json) Stored(params LearningEvidence[] rows)
    {
        var state = SkillMasteryProjector.Project(rows, Now);
        var json = JsonSerializer.Serialize(LearningStateWriter.Document.From(state, rows.Length, Now, new Dictionary<string, long>()), LearningStateWriter.Json);
        return (state, json);
    }

    [Fact]
    public void Read_GivesBackTheStateTheWriterStored()
    {
        var (written, json) = Stored(
            Row("Grammar", EvidenceFinality.Final, 0.8m, 1.0m, "B2", EvidenceSources.Placement, 1, "1"),
            Row("Vocabulary", EvidenceFinality.Provisional, 0.4m, 0.5m, null, EvidenceSources.Placement, 1, "1"),
            Row("Reading", EvidenceFinality.Engagement, null, 0m, null, EvidenceSources.Placement, 1, "1"),
            Row("Reading", EvidenceFinality.Final, 0.9m, 1.0m, "C1", EvidenceSources.MentorGrade, 2, "9"),
            Row("Reading", EvidenceFinality.Final, 0.9m, 1.0m, "C1", EvidenceSources.MentorGrade, 3, "8"));

        var read = LearningStateReader.Read(json);

        Assert.NotNull(read);
        Assert.Equal(written.WeakestSkill, read.WeakestSkill);
        Assert.Equal(written.StrongestSkill, read.StrongestSkill);
        Assert.Equal(CompanionSkills.All, read.Skills.Select(s => s.Skill));
        foreach (var skill in CompanionSkills.All)
            Assert.Equal(written.Of(skill), read.Of(skill));
    }

    [Fact]
    public void Read_KeepsALevelThatIsHeldUntilASecondResultConfirmsTheLowerOne()
    {
        // Newest Final result is lower than the one before: the level stays, and the lower one waits.
        var (written, json) = Stored(
            Row("Grammar", EvidenceFinality.Final, 0.9m, 1.0m, "B2", EvidenceSources.Placement, 5, "1"),
            Row("Grammar", EvidenceFinality.Final, 0.6m, 1.0m, "B1", EvidenceSources.Placement, 1, "2"));
        Assert.Equal("B1", written.Of("Grammar").Measured!.HeldBand);

        var measured = LearningStateReader.Read(json)!.Of("Grammar").Measured!;

        Assert.Equal("B2", measured.Band);
        Assert.Equal("B1", measured.HeldBand);
        Assert.Equal(EvidenceSources.Placement, measured.Source);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("{}")]
    [InlineData("[]")]
    [InlineData("null")]
    [InlineData("{not json")]
    // The first version of the column held only these two highlights, with no version number.
    [InlineData("{\"StrongestSkill\":{\"Id\":2,\"Name\":\"Reading\",\"Percent\":82},\"WeakestSkill\":{\"Id\":4,\"Name\":\"Grammar\",\"Percent\":41}}")]
    [InlineData("{\"version\":1,\"skills\":[]}")]
    [InlineData("{\"version\":3,\"skills\":[]}")]
    [InlineData("{\"version\":2}")]
    public void Read_WhenThereIsNoReadableVersion2State_IsNullNotAFailure(string? json) =>
        Assert.Null(LearningStateReader.Read(json));

    [Fact]
    public void Read_AlwaysListsAllSevenSkills_EvenWhenTheStoredCopyLacksSome()
    {
        var json = """
            {"version":2,"computedAt":"2026-11-18T10:00:00+00:00","ledgerRows":1,
             "skills":[{"skill":"Grammar","status":"Developing","score":0.7,"confidence":0.5,"evidenceCount":2,"lastEvidenceAt":null,"measured":null},
                       {"skill":"Cooking","status":"Solid","score":1,"confidence":1,"evidenceCount":9,"lastEvidenceAt":null,"measured":null}],
             "strongestSkill":null,"weakestSkill":null}
            """;

        var read = LearningStateReader.Read(json)!;

        Assert.Equal(CompanionSkills.All, read.Skills.Select(s => s.Skill));
        Assert.Equal(MasteryStatus.Developing, read.Of("Grammar").Status);
        Assert.Equal(0.7m, read.Of("Grammar").Score);
        var missing = read.Of("Reading");
        Assert.Equal((MasteryStatus.NoData, (decimal?)null, 0m, 0), (missing.Status, missing.Score, missing.Confidence, missing.EvidenceCount));
        Assert.Null(missing.Measured);
    }

    [Fact]
    public void Read_IgnoresASkillNameItDoesNotKnow_InTheHighlights()
    {
        var json = """
            {"version":2,"computedAt":"2026-11-18T10:00:00+00:00","ledgerRows":1,"skills":[],
             "strongestSkill":{"id":1,"name":"Cooking","percent":90},"weakestSkill":{"id":2,"name":"Reading","percent":10}}
            """;

        var read = LearningStateReader.Read(json)!;

        Assert.Null(read.StrongestSkill);
        Assert.Equal("Reading", read.WeakestSkill);
    }
}
