using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>What a practice prompt says about the student's level, skill by skill.</summary>
public class PracticeLevelTests
{
    private static readonly DateTimeOffset Measured = new(2026, 11, 18, 9, 0, 0, TimeSpan.Zero);

    private static StudentSkillLevelDto Level(string skill, string? band, decimal? score = 0.6m, decimal confidence = 0.4m, string? held = null, string status = "Developing") =>
        new(skill, band, held, status, score, confidence, band is null ? null : EvidenceSources.Placement, band is null ? null : Measured);

    // ---- the wording

    [Fact]
    public void Block_ForATargetSkillThatWasMeasured_StatesItsLevelAndDay()
    {
        var block = StudentLevelWording.PracticeLevelBlock([Level("Grammar", "B2")], ["Grammar"]);

        Assert.Contains("  Grammar: B2 (question level, measured 2026-11-18)", block);
        Assert.DoesNotContain(StudentLevelWording.Unmeasured, block);
    }

    [Fact]
    public void Block_ForATargetSkillThatWasNeverMeasured_StartsEasyInsteadOfAssumingALevel()
    {
        var block = StudentLevelWording.PracticeLevelBlock([Level("Vocabulary", null)], ["Vocabulary"]);

        Assert.Contains("  Vocabulary: " + StudentLevelWording.Unmeasured, block);
    }

    [Fact]
    public void Block_ForACombinedSkill_DescribesEachPartAndNeverMergesThemIntoOneLevel()
    {
        var block = StudentLevelWording.PracticeLevelBlock([Level("Grammar", "B2"), Level("Vocabulary", null)], ["Grammar", "Vocabulary"]);

        Assert.Contains("  Grammar: B2 (question level, measured 2026-11-18)", block);
        Assert.Contains("  Vocabulary: " + StudentLevelWording.Unmeasured, block);
    }

    [Fact]
    public void Block_WhenALowerNewestResultIsStillWaiting_TellsTheModelNotToAssumeLower()
    {
        var block = StudentLevelWording.PracticeLevelBlock([Level("Grammar", "B2", held: "B1")], ["Grammar"]);

        Assert.Contains("Grammar: B2 (question level, measured 2026-11-18); the newest result (B1) was lower and is not confirmed yet, so do not assume a lower level", block);
    }

    [Fact]
    public void Block_ListsOtherSkillsOnlyWhenTheyHaveALevel_InTheOrderOfTheCompanion()
    {
        var block = StudentLevelWording.PracticeLevelBlock(
            [Level("Grammar", "B2"), Level("Reading", "C1"), Level("Listening", "B1"), Level("Speaking", null), Level("Writing", null)], ["Grammar"]);

        // Reading comes before Listening in CompanionSkills.All; Speaking and Writing have no level, so they are not mentioned at all.
        Assert.Contains("  Other skills with a measured level: Reading C1, Listening B1", block);
        Assert.DoesNotContain("Speaking", block.Replace("Do not infer Speaking, Pronunciation or Writing", ""));
    }

    [Fact]
    public void Block_ForASkillItDoesNotKnow_SaysTheLevelIsUnknownInsteadOfGuessing()
    {
        var block = StudentLevelWording.PracticeLevelBlock([Level("Grammar", "B2")], []);

        Assert.Contains("  The skill of this task: " + StudentLevelWording.Unmeasured, block);
        // The measured skill is still shown, as one the task is not about.
        Assert.Contains("Other skills with a measured level: Grammar B2", block);
    }

    [Fact]
    public void Block_AlwaysSaysTheseAreEstimatesAndNotToInferTheOtherSkills()
    {
        var block = StudentLevelWording.PracticeLevelBlock([], ["Grammar"]);

        Assert.Contains("not certified CEFR levels", block);
        Assert.Contains("Do not infer Speaking, Pronunciation or Writing ability from them", block);
        Assert.Equal(block, StudentLevelWording.PracticeLevelBlock([], ["Grammar"]));
    }

    [Fact]
    public void Block_SendsOnlyLevelsAndDays_NeverScoresOrCounts()
    {
        var block = StudentLevelWording.PracticeLevelBlock([Level("Grammar", "B2", score: 0.8123m, confidence: 0.3333m)], ["Grammar"]);

        Assert.DoesNotContain("0.81", block);
        Assert.DoesNotContain("0.33", block);
    }
}
