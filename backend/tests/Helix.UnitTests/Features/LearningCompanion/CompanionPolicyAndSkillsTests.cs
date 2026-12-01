using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

public class CompanionPolicyAndSkillsTests
{
    private static readonly CompanionEvidencePolicy Policy = CompanionEvidencePolicy.Default;

    [Theory]
    [InlineData(EvidenceSources.MentorGrade, EvidenceFinality.Final, 1.0)]
    [InlineData(EvidenceSources.Placement, EvidenceFinality.Final, 1.0)]
    [InlineData(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional, 0.6)]
    [InlineData(EvidenceSources.SpeakingAssessment, EvidenceFinality.Final, 1.0)]
    [InlineData(EvidenceSources.SpeakingMistake, EvidenceFinality.Provisional, 0.5)]
    [InlineData(EvidenceSources.ListeningQuiz, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.FixIt, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.Workout, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.SkillDrill, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.Vocabulary, EvidenceFinality.Provisional, 0.3)]
    public void WeightFor_GivesEachSourceItsAgreedWeight(string source, EvidenceFinality finality, double expected) =>
        Assert.Equal((decimal)expected, Policy.WeightFor(source, finality));

    [Theory]
    [InlineData(EvidenceSources.Placement)]
    [InlineData(EvidenceSources.MentorGrade)]
    [InlineData(EvidenceSources.SpeakingSession)]
    [InlineData("SomethingNew")]
    public void WeightFor_EngagementAlwaysWeighsNothing(string source) =>
        Assert.Equal(0m, Policy.WeightFor(source, EvidenceFinality.Engagement));

    [Theory]
    [InlineData(EvidenceSources.SpeakingSession, EvidenceFinality.Final)]    // an AI-summarised session is never a final measurement
    [InlineData(EvidenceSources.Vocabulary, EvidenceFinality.Final)]
    [InlineData(EvidenceSources.SpeakingAssessment, EvidenceFinality.Provisional)] // only the progression rule sets a speaking level
    [InlineData(EvidenceSources.MentorGrade, EvidenceFinality.Provisional)]
    [InlineData("SomethingNew", EvidenceFinality.Provisional)]
    public void WeightFor_ASourceMayNotClaimAFinalityItDoesNotHave(string source, EvidenceFinality finality) =>
        Assert.Null(Policy.WeightFor(source, finality));

    [Theory]
    [InlineData("Speaking", "Speaking", 1.0)]
    [InlineData("pronunciation", "Pronunciation", 1.0)]
    [InlineData("  Reading ", "Reading", 1.0)]
    [InlineData("Listening", "Listening", 1.0)]
    [InlineData("Writing", "Writing", 1.0)]
    [InlineData("Grammar", "Grammar", 1.0)]
    [InlineData("VOCABULARY", "Vocabulary", 1.0)]
    public void FromSkillArea_MapsASingleSkillWhole(string name, string skill, double share)
    {
        var shares = CompanionSkills.FromSkillArea(name);

        var only = Assert.Single(shares);
        Assert.Equal(skill, only.Skill);
        Assert.Equal((decimal)share, only.Fraction);
    }

    [Theory]
    [InlineData("Grammar & Vocabulary")]
    [InlineData("Language Use")]
    [InlineData("language use")]
    public void FromSkillArea_ACombinedAreaInformsGrammarAndVocabularyHalfEach(string name)
    {
        var shares = CompanionSkills.FromSkillArea(name);

        Assert.Equal([CompanionSkills.Grammar, CompanionSkills.Vocabulary], shares.Select(s => s.Skill));
        Assert.Equal(1m, shares.Sum(s => s.Fraction)); // one graded item is never counted twice
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Telepathy")]
    public void FromSkillArea_AnUnknownAreaInformsNoSkill(string? name) =>
        Assert.Empty(CompanionSkills.FromSkillArea(name));

    [Fact]
    public void Skills_AreExactlyTheSevenTheDatabaseKnows() =>
        Assert.Equal(7, CompanionSkills.All.Distinct().Count());
}
