using Helix.Application.Common.Exceptions;
using Helix.Application.Features.LearningCompanion.DailyPlan;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;
using Helix.UnitTests.Features.SelfStudy;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>Today's plan: which steps a goal gives, which are done, and that the plan stays put during the day.</summary>
public class DailyPlanTests
{
    private static readonly string[] AllSkills = ["Grammar", "Vocabulary", "Reading"];

    private static Recommendation Practice(string skill, string? tag = null, RecommendationReason reason = RecommendationReason.WeakestSkill) =>
        new(RecommendationKind.Practice, reason, skill, tag, 10);

    private static Recommendation Placement() =>
        new(RecommendationKind.Placement, RecommendationReason.PlacementNeeded, null, null, 20);

    // --- the rules ---

    [Fact]
    public void Build_TenMinutes_IsTwoStepsStartingWithThePlannersSuggestion()
    {
        var steps = DailyPlanner.Build([Practice("Vocabulary", "articles")], AllSkills, [], 10);

        Assert.Equal(["Vocabulary", "Grammar"], steps.Select(s => s.Skill));
        Assert.Equal(("WeakestSkill", "articles"), (steps[0].Reason, steps[0].DetailTag));
        Assert.Equal("KeepSharp", steps[1].Reason);
    }

    [Theory]
    [InlineData(5, 1)]
    [InlineData(10, 2)]
    [InlineData(15, 3)]
    public void Build_StepCountFollowsTheGoal(int goal, int expected) =>
        Assert.Equal(expected, DailyPlanner.Build([Practice("Grammar")], AllSkills, [], goal).Count);

    [Fact]
    public void Build_PlacementIsNeverAStep_AndSkillsThatCannotBeStudiedAreLeftOut()
    {
        var steps = DailyPlanner.Build([Placement(), Practice("Reading")], ["Grammar", "Vocabulary"], [], 15);

        Assert.DoesNotContain(steps, s => s.Skill == "Reading");
        Assert.All(steps, s => Assert.Equal("Practice", s.Kind));
    }

    [Fact]
    public void Build_SkillsAtTheirCeilingComeLast()
    {
        var steps = DailyPlanner.Build([Practice("Reading")], AllSkills, ["Grammar"], 15);

        Assert.Equal(["Reading", "Vocabulary", "Grammar"], steps.Select(s => s.Skill));
    }

    [Fact]
    public void Build_OneSkillToStudy_RepeatsItForALongerGoal()
    {
        var steps = DailyPlanner.Build([Practice("Grammar", "tenses")], ["Grammar"], [], 15);

        Assert.Equal(["Grammar", "Grammar", "Grammar"], steps.Select(s => s.Skill));
        Assert.Equal("tenses", steps[0].DetailTag);
        Assert.Null(steps[1].DetailTag);
    }

    [Fact]
    public void Build_WhenThePlannerSuggestsOnlyPlacement_TheStudiableSkillsFillThePlan()
    {
        var steps = DailyPlanner.Build([Placement()], AllSkills, [], 10);

        Assert.Equal(["Grammar", "Vocabulary"], steps.Select(s => s.Skill));
    }

    [Fact]
    public void Build_NothingToStudy_IsNoSteps() =>
        Assert.Empty(DailyPlanner.Build([Placement()], [], [], 15));

    [Fact]
    public void Done_AFinishedSetOfTheSkillPaysTheStep_AnEarlyEndNeedsThreeAnswers()
    {
        var steps = DailyPlanner.Build([Practice("Grammar")], AllSkills, [], 10);

        Assert.Equal([false, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 2, 5)]));
        Assert.Equal([true, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 3, 5)]));
        Assert.Equal([true, true], DailyPlanner.Done(steps, [new FinishedSet("Vocabulary", 5, 5), new FinishedSet("Grammar", 5, 5)]));
    }

    [Fact]
    public void Done_ASkillInThePlanTwiceNeedsTwoSets()
    {
        var steps = DailyPlanner.Build([Practice("Grammar")], ["Grammar"], [], 10);

        Assert.Equal([true, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5)]));
        Assert.Equal([true, true], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5), new FinishedSet("Grammar", 5, 5)]));
    }

    [Fact]
    public void Done_ASetThatIsShorterThanThreeQuestionsCountsWhenAllAreAnswered() =>
        Assert.Equal([true], DailyPlanner.Done([new DailyPlanStep("Practice", "Reading", null, "KeepSharp")], [new FinishedSet("Reading", 1, 1)]));

    [Fact]
    public void Resize_KeepsTheStepsAlreadyThere_AndAddsOrDropsAtTheEnd()
    {
        var current = DailyPlanner.Build([Practice("Vocabulary")], AllSkills, [], 10);
        var fresh = DailyPlanner.Build([Practice("Grammar")], AllSkills, [], 15);

        var bigger = DailyPlanner.Resize(current, fresh, 15);
        var smaller = DailyPlanner.Resize(current, fresh, 5);

        Assert.Equal(["Vocabulary", "Grammar", "Reading"], bigger.Select(s => s.Skill));
        Assert.Equal(["Vocabulary"], smaller.Select(s => s.Skill));
    }

    [Fact]
    public void Parse_UnreadableStepsAreNoSteps() => Assert.Empty(DailyPlanner.Parse("not json"));

    // --- the handler ---

    private static SelfStudyFixture World(bool planSchema = true)
    {
        var world = new SelfStudyFixture(planSchema: planSchema);
        world.FillBank();
        return world;
    }

    [Fact]
    public async Task Get_TheFirstReadOfTheDaySavesThePlan_AndLaterReadsOnlyLook()
    {
        var world = World();

        var first = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        var savesAfterFirst = world.Saves;
        var second = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.True(first.Ready);
        Assert.Equal((new DateOnly(2026, 11, 27), 10, 2), (first.PlanDate, first.GoalMinutes, first.Steps.Count));
        Assert.Equal(1, savesAfterFirst);
        Assert.Equal(savesAfterFirst, world.Saves);
        Assert.Equal(first.Steps.Select(s => s.Skill), second.Steps.Select(s => s.Skill));
        var stored = Assert.Single(world.Plans);
        Assert.Equal((SelfStudyFixture.StudentId, 10), (stored.StudentId, stored.GoalMinutes));
    }

    [Fact]
    public async Task Get_ThePlanDoesNotChangeWhenTheEvidenceChangesDuringTheDay()
    {
        var world = World();
        var before = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        // Something that would change what is suggested: a placement test is now open.
        world.OpenPlacement();

        var after = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(before.Steps.Select(s => (s.Skill, s.Reason)), after.Steps.Select(s => (s.Skill, s.Reason)));
    }

    [Fact]
    public async Task Get_AFinishedSetOfTodayMarksItsStepDone_AndOneFromYesterdayDoesNot()
    {
        var world = World();
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        var firstSkill = plan.Steps[0].Skill;
        world.AddSession(firstSkill, SelfStudyStatuses.Completed, daysAgo: 1, answers: [true, true, true, true, true]);

        var yesterdayOnly = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddSession(firstSkill, SelfStudyStatuses.Completed, daysAgo: 0, answers: [true, false, true, true, true]);
        var withToday = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(0, yesterdayOnly.DoneCount);
        Assert.Equal(1, withToday.DoneCount);
        Assert.True(withToday.Steps[0].Done);
        Assert.Equal(1, withToday.NextStepIndex);
        Assert.False(withToday.Completed);
    }

    [Fact]
    public async Task Get_EveryStepDone_IsCompleteWithNoNextStep()
    {
        var world = World();
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        foreach (var step in plan.Steps)
            world.AddSession(step.Skill, SelfStudyStatuses.Completed, answers: [true, true, true, true, true]);

        var done = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.True(done.Completed);
        Assert.Null(done.NextStepIndex);
        Assert.Equal(plan.Steps.Count, done.DoneCount);
    }

    [Fact]
    public async Task Get_ASetStillOpenOrLeftWithoutAnswersDoesNotCount()
    {
        var world = World();
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddSession(plan.Steps[0].Skill, SelfStudyStatuses.Completed, answers: [true, null, null, null, null]);
        world.AddSession(plan.Steps[1].Skill, SelfStudyStatuses.InProgress, answers: [true, true, true, true, true]);

        var read = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(0, read.DoneCount);
    }

    [Fact]
    public async Task Get_ANewDayKeepsTheGoalOfTheNewestPlan()
    {
        var world = World();
        world.Plans.Add(new DailyStudyPlan
        {
            Id = 1, StudentId = SelfStudyFixture.StudentId, PlanDate = new DateOnly(2026, 11, 20), GoalMinutes = 5, StepsJson = "[]",
        });

        var today = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal((5, 1), (today.GoalMinutes, today.Steps.Count));
        Assert.Equal(2, world.Plans.Count);
    }

    [Fact]
    public async Task Get_WhenAnotherTabSavedTheDaysPlanFirst_ThatPlanStands()
    {
        var world = World();
        var theirs = new DailyStudyPlan
        {
            Id = 7, StudentId = SelfStudyFixture.StudentId, PlanDate = new DateOnly(2026, 11, 27), GoalMinutes = 5,
            StepsJson = DailyPlanner.Serialize([new DailyPlanStep("Practice", "Reading", null, "WeakestSkill")]),
        };
        var none = MockDbSetFactory.Create(new List<DailyStudyPlan>());
        // This request finds no plan, tries to insert, the unique index refuses, and it then reads the plan the other tab saved.
        world.Context.SetupSequence(c => c.DailyStudyPlans)
            .Returns(none.Object).Returns(none.Object)
            .Returns(MockDbSetFactory.Create(new List<DailyStudyPlan> { theirs }).Object);
        world.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException("duplicate plan"));

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal((5, 1), (plan.GoalMinutes, plan.Steps.Count));
        Assert.Equal("Reading", plan.Steps[0].Skill);
    }

    [Fact]
    public async Task Get_AnotherStudentsPlanIsNeverUsed()
    {
        var world = World();
        world.Plans.Add(new DailyStudyPlan
        {
            Id = 1, StudentId = SelfStudyFixture.OtherStudentId, PlanDate = new DateOnly(2026, 11, 27), GoalMinutes = 15, StepsJson = "[]",
        });

        var mine = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(10, mine.GoalMinutes);
        Assert.Equal(2, world.Plans.Count);
    }

    [Fact]
    public async Task SetGoal_AMidDayChangeKeepsTodaysSteps_AndAddsTheNewOnesAtTheEnd()
    {
        var world = World();
        var before = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        var bigger = await world.DailyPlan.Handle(new SetDailyGoalCommand(15), CancellationToken.None);
        var smaller = await world.DailyPlan.Handle(new SetDailyGoalCommand(5), CancellationToken.None);

        Assert.Equal(3, bigger.Steps.Count);
        Assert.Equal(before.Steps.Select(s => s.Skill), bigger.Steps.Take(2).Select(s => s.Skill));
        Assert.Equal([before.Steps[0].Skill], smaller.Steps.Select(s => s.Skill));
        Assert.Equal(5, Assert.Single(world.Plans).GoalMinutes);
    }

    [Fact]
    public async Task SetGoal_BeforeAnyPlanExists_StartsTodaysPlanWithThatGoal()
    {
        var world = World();

        var plan = await world.DailyPlan.Handle(new SetDailyGoalCommand(15), CancellationToken.None);

        Assert.Equal((15, 3), (plan.GoalMinutes, plan.Steps.Count));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(7)]
    [InlineData(20)]
    public void SetGoal_OnlyFiveTenOrFifteenIsAccepted(int minutes) =>
        Assert.False(new SetDailyGoalCommandValidator().Validate(new SetDailyGoalCommand(minutes)).IsValid);

    [Theory]
    [InlineData(5)]
    [InlineData(10)]
    [InlineData(15)]
    public void SetGoal_TheThreeGoalsAreValid(int minutes) =>
        Assert.True(new SetDailyGoalCommandValidator().Validate(new SetDailyGoalCommand(minutes)).IsValid);

    [Fact]
    public async Task Get_WithoutThePlanTable_IsNotReadyAndSavesNothing()
    {
        var world = World(planSchema: false);

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.False(plan.Ready);
        Assert.Empty(plan.Steps);
        Assert.Equal(0, world.Saves);
    }

    [Fact]
    public async Task Get_WithoutTheSelfStudyTables_IsNotReady()
    {
        var world = new SelfStudyFixture(schema: false);

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.False(plan.Ready);
        Assert.Empty(world.Plans);
    }

    [Fact]
    public async Task Get_ANonStudentIsRefused()
    {
        var world = World();
        world.SignedIn = 9999;

        await Assert.ThrowsAnyAsync<Exception>(() => world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None));
    }
}
