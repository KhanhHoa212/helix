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

    private static Recommendation Review(string skill, string topic, string opens) =>
        new(RecommendationKind.Review, RecommendationReason.RecurringMistake, skill, topic, 5)
        {
            Topic = new RecommendationTopic(topic, "Topic", "Chủ điểm", 3, 0, 0, null, opens),
        };

    // --- the rules ---

    [Fact]
    public void Build_TenMinutes_IsTwoStepsStartingWithThePlannersSuggestionAndSpeaking()
    {
        var steps = DailyPlanner.Build([Practice("Vocabulary", "articles")], AllSkills, [], 10);

        Assert.Equal(["Vocabulary", "Speaking"], steps.Select(s => s.Skill));
        Assert.Equal(("WeakestSkill", "articles"), (steps[0].Reason, steps[0].DetailTag));
        Assert.Equal("KeepSharp", steps[1].Reason);
    }

    [Fact]
    public void Build_FifteenMinutes_SpansSelfStudySpeakingAndListening()
    {
        var steps = DailyPlanner.Build([Practice("Grammar", "tenses")], AllSkills, [], 15);

        Assert.Equal(["Grammar", "Speaking", "Listening"], steps.Select(s => s.Skill));
        Assert.Equal(("WeakestSkill", "tenses"), (steps[0].Reason, steps[0].DetailTag));
        Assert.Equal("KeepSharp", steps[1].Reason);
        Assert.Equal("KeepSharp", steps[2].Reason);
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
        // When the planner only suggests Placement, the fallback written pillar avoids a ceiling-ready skill first.
        var steps = DailyPlanner.Build([Placement()], AllSkills, ["Grammar"], 15);

        Assert.Equal(["Vocabulary", "Speaking", "Listening"], steps.Select(s => s.Skill));
    }

    [Fact]
    public void Build_OneSkillToStudy_StillPairsWithSpeakingAndListening()
    {
        var steps = DailyPlanner.Build([Practice("Grammar", "tenses")], ["Grammar"], [], 15);

        Assert.Equal(["Grammar", "Speaking", "Listening"], steps.Select(s => s.Skill));
        Assert.Equal("tenses", steps[0].DetailTag);
        Assert.Null(steps[1].DetailTag);
    }

    [Fact]
    public void Build_WhenThePlannerSuggestsOnlyPlacement_TheStudiableSkillsFillThePlan()
    {
        var steps = DailyPlanner.Build([Placement()], AllSkills, [], 10);

        Assert.Equal(["Grammar", "Speaking"], steps.Select(s => s.Skill));
    }

    [Fact]
    public void Build_NothingToStudy_IsNoSteps() =>
        Assert.Empty(DailyPlanner.Build([Placement()], [], [], 15));

    [Fact]
    public void Done_AFinishedSetOfTheSkillPaysTheStep_AnEarlyEndNeedsThreeAnswers()
    {
        var steps = DailyPlanner.Build([Practice("Grammar")], AllSkills, [], 15);

        Assert.Equal([false, false, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 2, 5)]));
        Assert.Equal([true, false, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 3, 5)]));
        Assert.Equal([true, true, true], DailyPlanner.Done(steps,
            [new FinishedSet("Listening", 1, 1), new FinishedSet("Speaking", 1, 1), new FinishedSet("Grammar", 5, 5)]));
    }

    [Fact]
    public void Done_ASkillInThePlanTwiceNeedsTwoSets()
    {
        DailyPlanStep[] steps =
        [
            new("Practice", "Grammar", null, "WeakestSkill"),
            new("Practice", "Grammar", null, "KeepSharp"),
        ];

        Assert.Equal([true, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5)]));
        Assert.Equal([true, true], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5), new FinishedSet("Grammar", 5, 5)]));
    }

    // ---- a review of a topic (slice 3.1, decision D4: the planner's top pick is the written step)

    [Fact]
    public void Build_AReview_IsTheWrittenStep_AndKeepsWhereItOpens()
    {
        var steps = DailyPlanner.Build([Review("Grammar", "grammar.past", ReviewTargets.MistakeReview), Practice("Vocabulary")], AllSkills, [], 15);

        Assert.Equal(["Grammar", "Speaking", "Listening"], steps.Select(s => s.Skill));
        Assert.Equal(new DailyPlanStep("Review", "Grammar", "grammar.past", "RecurringMistake", ReviewTargets.MistakeReview), steps[0]);
    }

    // The mistake review needs no self-study questions, so a review of a skill the bank cannot serve still leads the plan.
    [Fact]
    public void Build_AMistakeReviewOfASkillSelfStudyCannotServe_StillLeadsThePlan() =>
        Assert.Equal("Review", DailyPlanner.Build(
            [Review("Vocabulary", "vocab.collocations", ReviewTargets.MistakeReview)], ["Grammar"], [], 5).Single().Kind);

    // A review that opens the mistake review is done only by a mistake review that asked about its topic (the review's topic row):
    // not by one about other topics of the skill, and not by a self-study set of the skill.
    [Fact]
    public void Done_AMistakeReviewStep_IsPaidOnlyByAReviewOfItsTopic_WhichPaysNoOtherStep()
    {
        DailyPlanStep[] steps =
        [
            new("Review", "Grammar", "grammar.past", "RecurringMistake", ReviewTargets.MistakeReview),
            new("Practice", "Grammar", null, "KeepSharp"),
        ];

        Assert.Equal([true, false], DailyPlanner.Done(steps, [Reviewed("Grammar", "grammar.past")]));
        Assert.Equal([false, false], DailyPlanner.Done(steps, [Reviewed("Grammar", "grammar.present")]));
        Assert.Equal([false, true], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5)]));
        Assert.Equal([true, true], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5), Reviewed("Grammar", "grammar.past")]));
    }

    // A review that opens self-study is done by a set of its skill, as a practice step is; a mistake review does not pay it.
    [Fact]
    public void Done_ASelfStudyReviewStep_IsPaidByASetOfItsSkill()
    {
        DailyPlanStep[] steps = [new("Review", "Grammar", "grammar.past", "RecurringMistake", ReviewTargets.SelfStudy)];

        Assert.Equal([false], DailyPlanner.Done(steps, [Reviewed("Grammar", "grammar.past")]));
        Assert.Equal([true], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5)]));
    }

    private static FinishedSet Reviewed(string skill, string topic) => new(skill, 1, 1, IsReview: true, Topic: topic);

    // The Hub lets a student swap the written step for another skill, and a student may open self-study on their own: a practice step
    // is about practising, so a set of another skill pays it once no step of that skill needs the set. A review step is about its
    // topic and is paid only as before; a speaking call or a listening quiz never pays a written step.
    [Fact]
    public void Done_ASetOfAnotherSkill_PaysAPracticeStepLeftOpen_ButNeverAReviewOrBeforeItsOwnSkill()
    {
        var steps = DailyPlanner.Build([Practice("Reading")], AllSkills, [], 15);

        Assert.Equal([true, false, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 5, 5)]));
        Assert.Equal([false, false, false], DailyPlanner.Done(steps, [new FinishedSet("Grammar", 2, 5)]));
        Assert.Equal([false, true, true], DailyPlanner.Done(steps, [new FinishedSet("Speaking", 1, 1), new FinishedSet("Listening", 1, 1)]));

        DailyPlanStep[] two = [new("Practice", "Reading", null, "WeakestSkill"), new("Practice", "Grammar", null, "KeepSharp")];
        Assert.Equal([false, true], DailyPlanner.Done(two, [new FinishedSet("Grammar", 5, 5)]));
        Assert.Equal([true, true], DailyPlanner.Done(two, [new FinishedSet("Vocabulary", 5, 5), new FinishedSet("Grammar", 5, 5)]));
        Assert.Equal([true], DailyPlanner.Done([new DailyPlanStep("Warmup", "Grammar", null, "NewStudent")], [new FinishedSet("Reading", 5, 5)]));

        DailyPlanStep[] reviews =
        [
            new("Review", "Grammar", "grammar.past", "RecurringMistake", ReviewTargets.SelfStudy),
            new("Review", "Grammar", "grammar.past", "RecurringMistake", ReviewTargets.MistakeReview),
        ];
        Assert.Equal([false, false], DailyPlanner.Done(reviews, [new FinishedSet("Reading", 5, 5)]));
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

        Assert.Equal(["Vocabulary", "Speaking", "Listening"], bigger.Select(s => s.Skill));
        Assert.Equal(["Vocabulary"], smaller.Select(s => s.Skill));
    }

    [Fact]
    public void Parse_UnreadableStepsAreNoSteps() => Assert.Empty(DailyPlanner.Parse("not json"));

    [Fact]
    public void Parse_AStepThisVersionCannotRun_IsLeftOut()
    {
        // Every version of the app shares one database, so today's plan may have been saved by a version with other kinds of step.
        var json = DailyPlanner.Serialize([
            new DailyPlanStep("Practice", "Grammar", null, "WeakestSkill"),
            new DailyPlanStep("Practice", "Writing", null, "KeepSharp"),
            new DailyPlanStep("Practice", "Speaking", null, "KeepSharp"),
            new DailyPlanStep("Practice", "Debate", null, "KeepSharp"),
            new DailyPlanStep("Practice", "Listening", null, "KeepSharp"),
        ]);

        Assert.Equal(["Grammar", "Speaking", "Listening"], DailyPlanner.Parse(json).Select(s => s.Skill));
    }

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
        Assert.Equal((new DateOnly(2026, 11, 27), 15, 3), (first.PlanDate, first.GoalMinutes, first.Steps.Count));
        Assert.Equal(1, savesAfterFirst);
        Assert.Equal(savesAfterFirst, world.Saves);
        Assert.Equal(first.Steps.Select(s => s.Skill), second.Steps.Select(s => s.Skill));
        var stored = Assert.Single(world.Plans);
        Assert.Equal((SelfStudyFixture.StudentId, 15), (stored.StudentId, stored.GoalMinutes));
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
        world.AddSession(plan.Steps[0].Skill, SelfStudyStatuses.Completed, answers: [true, true, true, true, true]);
        world.AddSpeakingSession(status: "Completed", daysAgo: 0);
        world.AddListeningAttempt(totalQuestions: 4, daysAgo: 0);

        var done = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.True(done.Completed);
        Assert.Null(done.NextStepIndex);
        Assert.Equal(plan.Steps.Count, done.DoneCount);
    }

    [Fact]
    public async Task Get_SpeakingAndListeningCompletionsToday_MarkTheirStepsDone_YesterdayOrActiveDoesNot()
    {
        var world = World();
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        Assert.Equal(["Speaking", "Listening"], plan.Steps.Skip(1).Select(s => s.Skill));

        // Active speaking call and yesterday's activities do not count toward today's plan.
        world.AddSpeakingSession(status: "Active", daysAgo: 0);
        world.AddSpeakingSession(status: "Completed", daysAgo: 1);
        world.AddListeningAttempt(totalQuestions: 4, daysAgo: 1);
        var beforeToday = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        Assert.Equal(0, beforeToday.DoneCount);

        // Today's completed speaking call and listening attempt mark steps 2 and 3 done.
        world.AddSpeakingSession(status: "Completed", daysAgo: 0);
        world.AddListeningAttempt(totalQuestions: 4, daysAgo: 0);
        var afterToday = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(2, afterToday.DoneCount);
        Assert.False(afterToday.Steps[0].Done);
        Assert.True(afterToday.Steps[1].Done);
        Assert.True(afterToday.Steps[2].Done);
        Assert.Equal(0, afterToday.NextStepIndex);
    }

    // The listening step opens a video where the student picks the quiz or the dictation: either one pays the step.
    [Fact]
    public async Task Get_ADictationFinishedToday_PaysTheListeningStep_AndCountsAsListeningPractisedToday()
    {
        var world = World();
        world.DictationSchema = true;
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddDictation(daysAgo: 1);
        world.AddDictation(totalSentences: 0, daysAgo: 0);

        var before = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddDictation(daysAgo: 0);
        var after = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal("Listening", plan.Steps[2].Skill);
        Assert.Equal(0, before.DoneCount);
        Assert.Empty(before.PracticedToday!);
        Assert.Equal([false, false, true], after.Steps.Select(s => s.Done));
        Assert.Equal(["Listening"], after.PracticedToday);
    }

    [Fact]
    public async Task Get_ADictation_NeverPaysTheWrittenOrSpeakingStep()
    {
        var world = World();
        world.DictationSchema = true;
        await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddDictation();
        world.AddDictation();

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(1, plan.DoneCount);
        Assert.True(plan.Steps[2].Done);
        Assert.Equal(0, plan.NextStepIndex);
    }

    [Fact]
    public async Task Get_WithoutTheDictationTable_DictationsAreNotRead()
    {
        var world = World();
        await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddDictation();

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(0, plan.DoneCount);
        Assert.Empty(plan.PracticedToday!);
    }

    // The overview shows speaking and listening even on a goal that leaves them out of the plan. It asks the plan what the student
    // really finished today, never whether the student did anything at all today (a vocabulary game used to tick speaking).
    [Fact]
    public async Task Get_AShortGoal_StillSaysWhichSkillsWereReallyPractisedToday()
    {
        var world = World();
        world.Plans.Add(new DailyStudyPlan
        {
            Id = 1, StudentId = SelfStudyFixture.StudentId, PlanDate = new DateOnly(2026, 11, 20), GoalMinutes = 5, StepsJson = "[]",
        });
        world.AddSpeakingSession(status: "Active", daysAgo: 0);
        world.AddSpeakingSession(status: "Completed", daysAgo: 1);
        world.AddListeningAttempt(totalQuestions: 4, daysAgo: 1);

        var before = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.DoesNotContain(before.Steps, s => s.Skill is "Speaking" or "Listening");
        Assert.Empty(before.PracticedToday!);

        world.AddSpeakingSession(status: "Completed", daysAgo: 0);
        world.AddListeningAttempt(totalQuestions: 4, daysAgo: 0);
        world.AddSession("Vocabulary", SelfStudyStatuses.Completed, answers: [true, true, false, true, true]);
        // Ended after one answer: too short to count for the plan, so not "practised" either.
        world.AddSession("Reading", SelfStudyStatuses.Completed, answers: [true, null, null, null, null]);

        var after = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(["Speaking", "Vocabulary", "Listening"], after.PracticedToday);
        Assert.Single(after.Steps);
        Assert.Equal(1, after.DoneCount);
    }

    [Fact]
    public async Task Get_ASetStillOpenOrLeftWithoutAnswersDoesNotCount()
    {
        var world = World();
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.AddSession(plan.Steps[0].Skill, SelfStudyStatuses.Completed, answers: [true, null, null, null, null]);
        world.AddSession(plan.Steps[0].Skill, SelfStudyStatuses.InProgress, answers: [true, true, true, true, true]);
        world.AddSpeakingSession(status: "Active", daysAgo: 0);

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
    public async Task Get_TodaysPlanSavedByAnotherVersion_ShowsOnlyTheStepsThisOneCanRun()
    {
        var world = World();
        world.Plans.Add(new DailyStudyPlan
        {
            Id = 1, StudentId = SelfStudyFixture.StudentId, PlanDate = new DateOnly(2026, 11, 27), GoalMinutes = 15,
            StepsJson = DailyPlanner.Serialize([
                new DailyPlanStep("Practice", "Writing", null, "KeepSharp"),
                new DailyPlanStep("Practice", "Reading", null, "WeakestSkill"),
                new DailyPlanStep("Practice", "Speaking", null, "KeepSharp"),
            ]),
        });

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(["Reading", "Speaking"], plan.Steps.Select(s => s.Skill));
        Assert.Equal((0, false, 0), (plan.DoneCount, plan.Completed, plan.NextStepIndex));
    }

    // The topic said wrong again and again leads today's plan. Today's mistake review pays that step only once it asked about the topic
    // (its topic row); its skill row alone, or a review of another topic, does not.
    [Fact]
    public async Task Get_ATopicSaidWrongAgainAndAgain_LeadsThePlan_AndTodaysReviewOfThatTopicPaysIt()
    {
        var world = World();
        var now = SelfStudyFixture.Now;
        world.Memories.Add(new StudentAiMemory
        {
            StudentId = SelfStudyFixture.StudentId,
            LearningMemoryJson = System.Text.Json.JsonSerializer.Serialize(new Helix.Application.Features.AiPractice.DTOs.LearningMemoryPayload
            {
                RecordedMistakes =
                [
                    new() { Id = "past", MistakeType = "Grammar", TopicCode = "grammar.past", GrammarRuleTag = "past-simple",
                        MasteryStatus = "New", OccurrenceCount = 2, LastSeenAt = now.AddDays(-1), SeenAt = [now.AddDays(-1), now.AddDays(-3)] },
                ],
            }),
        });

        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        StudentLearningEvidence Row(long id, string? topic, int daysAgo = 0) => new()
        {
            Id = id, StudentId = SelfStudyFixture.StudentId, Source = "Workout", SourceRef = $"workout:w{id}", Skill = "Grammar",
            DetailTag = topic, Finality = topic is null ? "Provisional" : "Engagement", OccurredAt = now.AddDays(-daysAgo),
            IdempotencyKey = $"workout:w{id}:{topic ?? "Grammar"}",
        };
        world.Ledger.Add(Row(1, null));
        world.Ledger.Add(Row(2, "grammar.present"));
        world.Ledger.Add(Row(3, "grammar.past", daysAgo: 1));
        var notYet = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        world.Ledger.Add(Row(4, "grammar.past"));
        var paid = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        var step = plan.Steps[0];
        Assert.Equal(("Review", "Grammar", "grammar.past", "RecurringMistake", ReviewTargets.MistakeReview),
            (step.Kind, step.Skill, step.DetailTag, step.Reason, step.Target));
        Assert.False(string.IsNullOrWhiteSpace(step.TopicNameEn));
        Assert.False(plan.Steps[0].Done);
        Assert.False(notYet.Steps[0].Done);
        Assert.True(paid.Steps[0].Done);
        Assert.Equal(1, paid.DoneCount);
    }

    [Fact]
    public async Task Get_AnotherStudentsPlanIsNeverUsed()
    {
        var world = World();
        world.Plans.Add(new DailyStudyPlan
        {
            Id = 1, StudentId = SelfStudyFixture.OtherStudentId, PlanDate = new DateOnly(2026, 11, 27), GoalMinutes = 5, StepsJson = "[]",
        });

        var mine = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);

        Assert.Equal(15, mine.GoalMinutes);
        Assert.Equal(2, world.Plans.Count);
    }

    [Fact]
    public async Task SetGoal_AMidDayChangeKeepsTodaysSteps_AndAddsTheNewOnesAtTheEnd()
    {
        var world = World();
        var before = await world.DailyPlan.Handle(new SetDailyGoalCommand(10), CancellationToken.None);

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

    [Fact]
    public void ToDto_APracticeStepsWeakPoint_IsNamedByItsTopic_AndKeepsItsLabelToStartTheSet()
    {
        var steps = new List<DailyPlanStep>
        {
            new("Practice", "Grammar", "Past perfect and past simple", "WeakestSkill"),
            new("Practice", "Vocabulary", "Zqx", "SkillIdle"),        // a label no topic covers: no name, the screens fall back
            new("Practice", "Grammar", null, "LowestLevel"),
        };

        var dto = DailyPlanner.ToDto(new DateOnly(2026, 12, 16), 15, steps, []);

        var past = Helix.Application.Features.LearningCompanion.LearningTopics.Find("grammar.past")!;
        Assert.Equal(("Past perfect and past simple", past.NameEn, past.NameVi), (dto.Steps[0].DetailTag, dto.Steps[0].TopicNameEn, dto.Steps[0].TopicNameVi));
        Assert.Equal(("Zqx", (string?)null), (dto.Steps[1].DetailTag, dto.Steps[1].TopicNameEn));
        Assert.Null(dto.Steps[2].TopicNameVi);
    }
}
