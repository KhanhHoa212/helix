using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.GenerateAiSkillWorkout;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>What a practice prompt says about the student's level, skill by skill, and which skill a practice set is about by default.</summary>
public class PracticeLevelTests
{
    private static readonly DateTimeOffset Measured = new(2026, 11, 18, 9, 0, 0, TimeSpan.Zero);

    private static StudentSkillLevelDto Level(string skill, string? band, decimal? score = 0.6m, decimal confidence = 0.4m, string? held = null, string status = "Developing") =>
        new(skill, band, held, status, score, confidence, band is null ? null : EvidenceSources.Placement, band is null ? null : Measured);

    private static StudentAiContextSummaryDto Student(IReadOnlyList<StudentSkillLevelDto>? levels, string? weakest = null) => new(
        EffectiveCefrLevel: "A1", EffectiveCourseLevel: "Beginner", LearningGoals: [], DeviceAvailability: [],
        StrongestSkill: null, WeakestSkill: weakest is null ? null : new SkillHighlightDto(1, weakest, 30),
        ActiveWeaknesses: [], LastMentorFeedback: null, SkillLevels: levels);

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

    // ---- which skill a practice set is about by default

    [Fact]
    public void DefaultTarget_WithoutASkillState_KeepsTheOlderBehaviour()
    {
        Assert.Equal("Reading", PracticeSkills.DefaultTarget(Student(null, "Reading")));
        Assert.Equal(PracticeSkills.Combined, PracticeSkills.DefaultTarget(Student(null)));
    }

    [Fact]
    public void DefaultTarget_IsTheWeakestSkillATextQuizCanPractise()
    {
        // Speaking is weakest of all, but a text quiz cannot practise it.
        var levels = new[]
        {
            Level("Speaking", null, score: 0.10m, confidence: 0.7m), Level("Grammar", "B1", score: 0.50m, confidence: 0.7m),
            Level("Vocabulary", "B1", score: 0.30m, confidence: 0.7m), Level("Listening", null, score: 0.05m, confidence: 0.9m),
        };

        Assert.Equal("Vocabulary", PracticeSkills.DefaultTarget(Student(levels, weakest: "Speaking")));
    }

    [Fact]
    public void DefaultTarget_IgnoresASkillKnownTooLittleToRank()
    {
        var levels = new[] { Level("Grammar", "B1", score: 0.20m, confidence: 0.59m), Level("Reading", "B1", score: 0.60m, confidence: 0.60m) };

        Assert.Equal("Reading", PracticeSkills.DefaultTarget(Student(levels)));
    }

    [Fact]
    public void DefaultTarget_OnATie_GoesToTheSkillThatComesFirstInTheCompanion()
    {
        var levels = new[] { Level("Reading", "B1", score: 0.40m, confidence: 0.7m), Level("Grammar", "B1", score: 0.40m, confidence: 0.7m) };

        Assert.Equal("Grammar", PracticeSkills.DefaultTarget(Student(levels)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void DefaultTarget_WhenNothingQualifies_IsTheCombinedArea(bool onlyUnscoredOrOutOfReach)
    {
        var levels = onlyUnscoredOrOutOfReach
            ? new[] { Level("Grammar", null, score: null, confidence: 0m), Level("Speaking", null, score: 0.1m, confidence: 0.9m) }
            : Array.Empty<StudentSkillLevelDto>();

        Assert.Equal(PracticeSkills.Combined, PracticeSkills.DefaultTarget(Student(levels)));
    }

    // ---- the command: the student's own choice wins

    private static (GenerateAiSkillWorkoutCommandHandler Handler, Func<string?> Target) Command(StudentAiContextSummaryDto context, params SkillArea[] areas)
    {
        string? target = null;
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(context);
        var ai = new Mock<IPracticeQuestionGenerator>();
        ai.Setup(a => a.GenerateSkillWorkoutAsync(It.IsAny<StudentAiContextSummaryDto>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Callback<StudentAiContextSummaryDto, string, CancellationToken>((_, skill, _) => target = skill)
            .ReturnsAsync(new List<AiWorkoutQuestionDto>());
        var db = new Mock<IApplicationDbContext>();
        db.Setup(d => d.SkillAreas).Returns(areas.ToList().BuildMockDbSet().Object);
        return (new GenerateAiSkillWorkoutCommandHandler(sender.Object, ai.Object, db.Object), () => target);
    }

    [Fact]
    public async Task Command_WithoutAChoice_PractisesTheWeakestSkillATextQuizCanPractise()
    {
        var levels = new[] { Level("Speaking", null, score: 0.1m, confidence: 0.8m), Level("Reading", "B1", score: 0.3m, confidence: 0.8m) };
        var (handler, target) = Command(Student(levels, weakest: "Speaking"));

        await handler.Handle(new GenerateAiSkillWorkoutCommand(null), CancellationToken.None);

        Assert.Equal("Reading", target());
    }

    [Fact]
    public async Task Command_WithAChoice_PractisesThatSkillWhateverTheWeakestIs()
    {
        var levels = new[] { Level("Reading", "B1", score: 0.3m, confidence: 0.8m) };
        var (handler, target) = Command(Student(levels), new SkillArea { Id = 7, Name = "Vocabulary" });

        await handler.Handle(new GenerateAiSkillWorkoutCommand(7), CancellationToken.None);

        Assert.Equal("Vocabulary", target());
    }

    [Fact]
    public async Task Command_WithAChoiceThatDoesNotExist_FallsBackToTheDefault()
    {
        var levels = new[] { Level("Reading", "B1", score: 0.3m, confidence: 0.8m) };
        var (handler, target) = Command(Student(levels), new SkillArea { Id = 7, Name = "Vocabulary" });

        await handler.Handle(new GenerateAiSkillWorkoutCommand(99), CancellationToken.None);

        Assert.Equal("Reading", target());
    }
}
