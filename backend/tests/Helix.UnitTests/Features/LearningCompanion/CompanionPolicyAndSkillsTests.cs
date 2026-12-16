using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

public class CompanionPolicyAndSkillsTests
{
    private static readonly CompanionEvidencePolicy Policy = CompanionEvidencePolicy.Default;

    [Theory]
    [InlineData(EvidenceSources.Placement, EvidenceFinality.Final, 1.0)]
    [InlineData(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional, 0.6)]
    [InlineData(EvidenceSources.SpeakingAssessment, EvidenceFinality.Final, 1.0)]
    [InlineData(EvidenceSources.ListeningQuiz, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.FixIt, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.Workout, EvidenceFinality.Provisional, 0.4)]
    [InlineData(EvidenceSources.Vocabulary, EvidenceFinality.Provisional, 0.3)]
    [InlineData(EvidenceSources.ClassExercise, EvidenceFinality.Provisional, 0.6)]
    public void WeightFor_GivesEachSourceItsAgreedWeight(string source, EvidenceFinality finality, double expected) =>
        Assert.Equal((decimal)expected, Policy.WeightFor(source, finality));

    // A speaking call's parts (decision D2): its grammar check counts for less than the pronunciation service's measure, the call itself
    // keeps the source's weight, and a skill without its own weight falls back to the source's.
    [Theory]
    [InlineData(CompanionSkills.Speaking, 0.6)]
    [InlineData(CompanionSkills.Grammar, 0.3)]
    [InlineData(CompanionSkills.Pronunciation, 0.6)]
    [InlineData(null, 0.6)]
    public void WeightFor_ASpeakingCallsParts_HaveTheirAgreedWeights(string? skill, double expected) =>
        Assert.Equal((decimal)expected, Policy.WeightFor(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional, skill));

    [Fact]
    public void WeightFor_ASkillWeightNeverLetsASourceClaimAFinalityItDoesNotHave() =>
        Assert.Null(Policy.WeightFor(EvidenceSources.SpeakingSession, EvidenceFinality.Final, CompanionSkills.Grammar));

    [Theory]
    [InlineData(EvidenceSources.Placement)]
    [InlineData(EvidenceSources.ClassExercise)]
    [InlineData(EvidenceSources.SpeakingSession)]
    [InlineData("SomethingNew")]
    public void WeightFor_EngagementAlwaysWeighsNothing(string source) =>
        Assert.Equal(0m, Policy.WeightFor(source, EvidenceFinality.Engagement));

    [Theory]
    [InlineData(EvidenceSources.SpeakingSession, EvidenceFinality.Final)]    // an AI-summarised session is never a final measurement
    [InlineData(EvidenceSources.Vocabulary, EvidenceFinality.Final)]
    [InlineData(EvidenceSources.SpeakingAssessment, EvidenceFinality.Provisional)] // only the progression rule sets a speaking level
    [InlineData(EvidenceSources.ClassExercise, EvidenceFinality.Final)]  // homework is practice, never a level
    [InlineData("MentorGrade", EvidenceFinality.Final)]                 // a mentor's total names no point (D1, 2026-12-13)
    [InlineData("SomethingNew", EvidenceFinality.Provisional)]
    [InlineData("SkillDrill", EvidenceFinality.Provisional)]      // the feature was removed
    [InlineData("SpeakingMistake", EvidenceFinality.Provisional)] // counted through the call's parts and the mistake list instead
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
