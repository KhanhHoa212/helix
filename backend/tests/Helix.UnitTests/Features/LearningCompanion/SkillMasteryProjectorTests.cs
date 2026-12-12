using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

public class SkillMasteryProjectorTests
{
    private static readonly DateTimeOffset Now = DateTimeOffset.Parse("2026-11-18T03:00:00Z");

    private static LearningEvidence Row(string skill, decimal? ratio, EvidenceFinality finality = EvidenceFinality.Provisional,
        decimal weight = 1m, double daysAgo = 0, string? band = null, string source = EvidenceSources.SelfStudy, string sourceRef = "1") =>
        new(source, sourceRef, skill, null, ratio, finality, weight, band, Now.AddDays(-daysAgo));

    private static SkillMastery Skill(string skill, params LearningEvidence[] rows) =>
        SkillMasteryProjector.Project(rows, Now).Of(skill);

    [Fact]
    public void Project_WithNoEvidence_HasAStateForEverySkillAndNothingInvented()
    {
        var state = SkillMasteryProjector.Project([], Now);

        Assert.Equal(CompanionSkills.All, state.Skills.Select(s => s.Skill));
        Assert.All(state.Skills, s =>
        {
            Assert.Equal(MasteryStatus.NoData, s.Status);
            Assert.Null(s.Score);
            Assert.Equal(0m, s.Confidence);
            Assert.Null(s.Measured);
            Assert.Null(state.AiLevelOf(s.Skill));
        });
        Assert.Null(state.WeakestSkill);
        Assert.Null(state.StrongestSkill);
    }

    [Fact]
    public void Project_WithOnlyEngagement_CountsTheEvidenceButHasNoScore()
    {
        var skill = Skill(CompanionSkills.Speaking,
            Row(CompanionSkills.Speaking, null, EvidenceFinality.Engagement, weight: 0m),
            Row(CompanionSkills.Speaking, null, EvidenceFinality.Engagement, weight: 0m, daysAgo: 2, sourceRef: "2"));

        Assert.Equal(MasteryStatus.NoData, skill.Status);
        Assert.Null(skill.Score);
        Assert.Equal(2, skill.EvidenceCount);
        Assert.Equal(Now, skill.LastEvidenceAt);
    }

    [Fact]
    public void Project_ARowWithNoWeightNeverMovesTheScore()
    {
        var skill = Skill(CompanionSkills.Grammar,
            Row(CompanionSkills.Grammar, 0.9m, weight: 1m),
            Row(CompanionSkills.Grammar, 0m, weight: 0m, sourceRef: "2"));

        Assert.Equal(0.9m, skill.Score);
    }

    [Theory]
    [InlineData(0.4, 0.9, MasteryStatus.Emerging)]   // confidence 0.133: too little to say anything
    [InlineData(1.0, 0.9, MasteryStatus.Developing)] // confidence 0.333: a high score is not yet trusted
    [InlineData(2.0, 0.9, MasteryStatus.Solid)]      // confidence 0.667 and a high score
    [InlineData(2.0, 0.5, MasteryStatus.Developing)] // enough evidence, score below the bar
    [InlineData(3.0, 0.7, MasteryStatus.Solid)]      // the score bar is inclusive
    [InlineData(3.0, 0.69, MasteryStatus.Developing)]
    public void Project_Status_FollowsScoreAndConfidenceThresholds(double weight, double ratio, MasteryStatus expected)
    {
        var skill = Skill(CompanionSkills.Grammar, Row(CompanionSkills.Grammar, (decimal)ratio, weight: (decimal)weight));

        Assert.Equal(expected, skill.Status);
    }

    [Fact]
    public void Project_ConfidenceStopsAtOneHoweverMuchEvidenceThereIs()
    {
        var skill = Skill(CompanionSkills.Grammar, Row(CompanionSkills.Grammar, 0.8m, weight: 30m));

        Assert.Equal(1m, skill.Confidence);
    }

    [Fact]
    public void Project_EvidenceLosesHalfItsWeightAfterTheHalfLife()
    {
        // An old poor result (21 days: half weight) and a new good one: (0.5 * 0.2 + 1 * 0.9) / 1.5.
        var skill = Skill(CompanionSkills.Grammar,
            Row(CompanionSkills.Grammar, 0.2m, daysAgo: 21),
            Row(CompanionSkills.Grammar, 0.9m, sourceRef: "2"));

        Assert.Equal(0.6667m, skill.Score);
    }

    [Fact]
    public void Project_OldEvidenceFadesTowardsNothing()
    {
        var skill = Skill(CompanionSkills.Grammar, Row(CompanionSkills.Grammar, 0.9m, weight: 3m, daysAgo: 210));

        Assert.Equal(0.9m, skill.Score);
        Assert.True(skill.Confidence < 0.01m);
        Assert.Equal(MasteryStatus.Emerging, skill.Status);
    }

    [Fact]
    public void Project_EvidenceDatedAheadOfNow_CountsInFullNotMoreThanFull()
    {
        var skill = Skill(CompanionSkills.Grammar, Row(CompanionSkills.Grammar, 0.8m, weight: 1m, daysAgo: -2));

        Assert.Equal(0.3333m, skill.Confidence);
    }

    [Fact]
    public void Project_AScoreOutsideZeroToOne_IsClamped()
    {
        var skill = Skill(CompanionSkills.Grammar, Row(CompanionSkills.Grammar, 1.7m), Row(CompanionSkills.Grammar, -0.5m, sourceRef: "2"));

        Assert.Equal(0.5m, skill.Score);
    }

    [Fact]
    public void Project_OnlyFinalEvidenceSetsAMeasuredLevel()
    {
        var skill = Skill(CompanionSkills.Reading,
            Row(CompanionSkills.Reading, 0.9m, EvidenceFinality.Provisional, band: "C1"),
            Row(CompanionSkills.Reading, 0.9m, EvidenceFinality.Engagement, weight: 0m, band: "C2", sourceRef: "2"));

        Assert.Null(skill.Measured);
        Assert.Null(SkillMasteryProjector.Project([Row(CompanionSkills.Reading, 0.9m, band: "C1")], Now).AiLevelOf(CompanionSkills.Reading));
    }

    [Fact]
    public void Project_TheLatestFinalLevelWinsWhenItIsNotLower_AndKeepsItsSourceAndDate()
    {
        var state = SkillMasteryProjector.Project([
            Row(CompanionSkills.Reading, 0.6m, EvidenceFinality.Final, band: "A2", source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 30),
            Row(CompanionSkills.Reading, 0.8m, EvidenceFinality.Final, band: "B1", source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 3),
        ], Now);

        var measured = state.Of(CompanionSkills.Reading).Measured!;
        Assert.Equal("B1", measured.Band);
        Assert.Equal(EvidenceSources.MentorGrade, measured.Source);
        Assert.Equal(Now.AddDays(-3), measured.At);
        Assert.Null(measured.HeldBand);
        Assert.Equal("B1", state.AiLevelOf(CompanionSkills.Reading));
        Assert.Null(state.AiLevelOf(CompanionSkills.Writing)); // no level is shared between skills
    }

    [Fact]
    public void Project_AFirstLowerLevelIsHeld_TheHigherOneStaysAndTheLowerOneIsReported()
    {
        var state = SkillMasteryProjector.Project([
            Row(CompanionSkills.Reading, 0.8m, EvidenceFinality.Final, band: "B1", source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 30),
            Row(CompanionSkills.Reading, 0.6m, EvidenceFinality.Final, band: "A2", source: EvidenceSources.Placement, sourceRef: "52", daysAgo: 3),
        ], Now);

        var measured = state.Of(CompanionSkills.Reading).Measured!;
        Assert.Equal("B1", measured.Band);
        Assert.Equal(Now.AddDays(-30), measured.At);
        Assert.Equal("A2", measured.HeldBand);
        Assert.Equal("B1", state.AiLevelOf(CompanionSkills.Reading));
    }

    [Fact]
    public void Project_ASecondLowerLevelBringsTheLevelDownToTheHigherOfTheTwo()
    {
        var state = SkillMasteryProjector.Project([
            Row(CompanionSkills.Reading, 0.8m, EvidenceFinality.Final, band: "B2", source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 60),
            Row(CompanionSkills.Reading, 0.6m, EvidenceFinality.Final, band: "A2", source: EvidenceSources.Placement, sourceRef: "52", daysAgo: 30),
            Row(CompanionSkills.Reading, 0.7m, EvidenceFinality.Final, band: "B1", source: EvidenceSources.Placement, sourceRef: "61", daysAgo: 3),
        ], Now);

        var measured = state.Of(CompanionSkills.Reading).Measured!;
        Assert.Equal("B1", measured.Band);
        Assert.Equal(Now.AddDays(-3), measured.At);
        Assert.Null(measured.HeldBand);
    }

    [Fact]
    public void Project_HoldingIsPerSkill_ALowerResultInOneSkillDoesNotHoldAnother()
    {
        var state = SkillMasteryProjector.Project([
            Row(CompanionSkills.Grammar, 0.8m, EvidenceFinality.Final, band: "B2", source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 30),
            Row(CompanionSkills.Reading, 0.8m, EvidenceFinality.Final, band: "B2", source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 30),
            Row(CompanionSkills.Grammar, 0.5m, EvidenceFinality.Final, band: "A2", source: EvidenceSources.Placement, sourceRef: "52", daysAgo: 3),
            Row(CompanionSkills.Reading, 0.9m, EvidenceFinality.Final, band: "C1", source: EvidenceSources.Placement, sourceRef: "52", daysAgo: 3),
        ], Now);

        Assert.Equal("A2", state.Of(CompanionSkills.Grammar).Measured!.HeldBand);
        Assert.Equal("C1", state.AiLevelOf(CompanionSkills.Reading));
    }

    [Fact]
    public void Project_ALevelOfOneSkillIsNotALevelOfAnother()
    {
        var state = SkillMasteryProjector.Project([Row(CompanionSkills.Grammar, 0.9m, EvidenceFinality.Final, band: "B2", source: EvidenceSources.Placement)], Now);

        Assert.Equal("B2", state.AiLevelOf(CompanionSkills.Grammar));
        Assert.All(CompanionSkills.All.Where(s => s != CompanionSkills.Grammar), s => Assert.Null(state.AiLevelOf(s)));
    }

    [Fact]
    public void Project_WeakestAndStrongest_ComeOnlyFromSkillsWithEnoughConfidence()
    {
        var state = SkillMasteryProjector.Project([
            Row(CompanionSkills.Grammar, 0.4m, weight: 2m),
            Row(CompanionSkills.Vocabulary, 0.9m, weight: 2m, sourceRef: "2"),
            Row(CompanionSkills.Reading, 0.1m, weight: 0.3m, sourceRef: "3"),   // the lowest score, but too little evidence
            Row(CompanionSkills.Speaking, 1.0m, weight: 0.3m, sourceRef: "4"),  // the highest score, but too little evidence
        ], Now);

        Assert.Equal(CompanionSkills.Grammar, state.WeakestSkill);
        Assert.Equal(CompanionSkills.Vocabulary, state.StrongestSkill);
    }

    [Theory]
    [InlineData(0.4, CompanionSkills.Grammar, null)]  // the only confident skill is not solid: it is the one to work on
    [InlineData(0.9, null, CompanionSkills.Grammar)]  // ...and when it is solid it is the strength
    public void Project_WithOneConfidentSkill_NamesItOnlyOnTheSideItBelongsTo(double ratio, string? weakest, string? strongest)
    {
        var state = SkillMasteryProjector.Project([Row(CompanionSkills.Grammar, (decimal)ratio, weight: 2m)], Now);

        Assert.Equal(weakest, state.WeakestSkill);
        Assert.Equal(strongest, state.StrongestSkill);
    }

    [Fact]
    public void Project_WithEqualScores_NamesNeitherAsWeakestOrStrongest()
    {
        var state = SkillMasteryProjector.Project([
            Row(CompanionSkills.Grammar, 0.6m, weight: 2m),
            Row(CompanionSkills.Vocabulary, 0.6m, weight: 2m, sourceRef: "2"),
        ], Now);

        Assert.Null(state.WeakestSkill);
        Assert.Null(state.StrongestSkill);
    }

    [Fact]
    public void Project_IgnoresEvidenceForAnUnknownSkill()
    {
        var state = SkillMasteryProjector.Project([Row("Telepathy", 0.9m, weight: 3m)], Now);

        Assert.All(state.Skills, s => Assert.Equal(MasteryStatus.NoData, s.Status));
        Assert.Equal(CompanionSkills.All.Count, state.Skills.Count);
    }

    [Fact]
    public void Project_GivesTheSameStateWhateverOrderTheRowsComeIn()
    {
        LearningEvidence[] rows = [
            Row(CompanionSkills.Reading, 0.8m, EvidenceFinality.Final, band: "B1", source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 5),
            Row(CompanionSkills.Reading, 0.7m, EvidenceFinality.Final, band: "B2", source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 5),
            Row(CompanionSkills.Grammar, 0.5m, daysAgo: 1, sourceRef: "3"),
            Row(CompanionSkills.Grammar, 0.9m, daysAgo: 9, sourceRef: "4"),
        ];

        var forward = SkillMasteryProjector.Project(rows, Now);
        var backward = SkillMasteryProjector.Project(rows.Reverse(), Now);

        Assert.Equal(forward.Skills, backward.Skills);
        Assert.Equal(forward.WeakestSkill, backward.WeakestSkill);
        Assert.Equal("B2", forward.AiLevelOf(CompanionSkills.Reading)); // same instant: the later source reference wins, whatever the order
    }

    [Fact]
    public void Project_UsesTheStoredWeightNotTheCurrentPolicy()
    {
        var heavy = new CompanionEvidencePolicy { ConfidenceFullWeight = 1m };

        var skill = SkillMasteryProjector.Project([Row(CompanionSkills.Grammar, 0.9m, weight: 1m)], Now, heavy).Of(CompanionSkills.Grammar);

        Assert.Equal(1m, skill.Confidence);
        Assert.Equal(MasteryStatus.Solid, skill.Status);
    }

    // The ledger only grows: a record measured again (a regraded submission) adds a row, and only its newest row is its measurement.
    [Fact]
    public void Project_ARecordMeasuredAgain_OnlyItsNewestRowCounts()
    {
        var skill = Skill(CompanionSkills.Grammar,
            Row(CompanionSkills.Grammar, 0.4m, EvidenceFinality.Final, source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 5),
            Row(CompanionSkills.Grammar, 0.9m, EvidenceFinality.Final, source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 1));

        Assert.Equal(0.9m, skill.Score);
        Assert.Equal(1, skill.EvidenceCount);
        Assert.Equal(Now.AddDays(-1), skill.LastEvidenceAt);
    }

    [Fact]
    public void Project_RowsOfOneRecordDatedAlike_TheOneRecordedLastWins()
    {
        var skill = Skill(CompanionSkills.Grammar,
            Row(CompanionSkills.Grammar, 0.4m, source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 1),
            Row(CompanionSkills.Grammar, 0.7m, source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 1));

        Assert.Equal(0.7m, skill.Score);
    }

    // A record names a measurement only together with its source and skill: a placement measures several skills at once, and two features may
    // number their records alike.
    [Fact]
    public void Project_TheSameReferenceOnAnotherSkillOrFromAnotherSource_IsAnotherMeasurement()
    {
        var state = SkillMasteryProjector.Project(
        [
            Row(CompanionSkills.Grammar, 0.6m, EvidenceFinality.Final, source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 2),
            Row(CompanionSkills.Vocabulary, 0.8m, EvidenceFinality.Final, source: EvidenceSources.Placement, sourceRef: "40", daysAgo: 2),
            Row(CompanionSkills.Grammar, 1.0m, source: EvidenceSources.SelfStudy, sourceRef: "40", daysAgo: 1),
        ], Now);

        Assert.Equal(2, state.Of(CompanionSkills.Grammar).EvidenceCount);
        Assert.Equal(1, state.Of(CompanionSkills.Vocabulary).EvidenceCount);
    }

    // A corrected level replaces the old one at once: it is the same measurement fixed, not a second, lower measurement waiting for confirmation.
    [Fact]
    public void Project_ALevelCorrectedLater_IsTheRecordsLevel()
    {
        var skill = Skill(CompanionSkills.Reading,
            Row(CompanionSkills.Reading, 0.8m, EvidenceFinality.Final, band: "B1", source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 5),
            Row(CompanionSkills.Reading, 0.6m, EvidenceFinality.Final, band: "A2", source: EvidenceSources.MentorGrade, sourceRef: "9", daysAgo: 1));

        Assert.Equal("A2", skill.Measured!.Band);
        Assert.Null(skill.Measured.HeldBand);
    }

    // A source taken out of the policy can no longer be recorded, but what it recorded before still counts: the weight is the one stored in
    // the row, never looked up again.
    [Fact]
    public void Project_ARowFromARetiredSource_StillCountsWithItsStoredWeight()
    {
        var skill = Skill(CompanionSkills.Grammar, Row(CompanionSkills.Grammar, 0.5m, weight: 0.4m, source: "SkillDrill"));

        Assert.Equal(0.5m, skill.Score);
        Assert.Equal(1, skill.EvidenceCount);
    }

    // A mistake review writes its scored skill row and, beside it, one unscored row per topic it touched (slice 2.4). The topic rows only
    // detail the review: one review is one piece of evidence, however many topics it touched.
    [Fact]
    public void Project_TheTopicRowsOfAReview_AreNotCountedAsEvidenceOfTheirOwn()
    {
        var skill = Skill(CompanionSkills.Grammar,
            Row(CompanionSkills.Grammar, 0.6m, source: EvidenceSources.Workout, sourceRef: "workout:w1"),
            new LearningEvidence(EvidenceSources.Workout, "workout:w1:grammar.past", CompanionSkills.Grammar, "grammar.past", null,
                EvidenceFinality.Engagement, 0m, null, Now),
            new LearningEvidence(EvidenceSources.Workout, "workout:w1:grammar.present", CompanionSkills.Grammar, "grammar.present", null,
                EvidenceFinality.Engagement, 0m, null, Now));

        Assert.Equal((1, 0.6m), (skill.EvidenceCount, skill.Score));
    }

    // A Fix it drill of a sound names the sound too, but it is an activity of its own.
    [Fact]
    public void Project_AFixItRowThatNamesASound_StillCounts()
    {
        var skill = Skill(CompanionSkills.Pronunciation,
            new LearningEvidence(EvidenceSources.FixIt, "fixit:th:1", CompanionSkills.Pronunciation, "sound./θ/", 1m,
                EvidenceFinality.Provisional, 0.4m, null, Now));

        Assert.Equal(1, skill.EvidenceCount);
    }
}
