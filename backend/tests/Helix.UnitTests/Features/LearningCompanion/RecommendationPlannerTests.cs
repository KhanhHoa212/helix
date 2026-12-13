using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>The rules that decide what a student should do today, one at a time and in order.</summary>
public class RecommendationPlannerTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 19, 10, 0, 0, TimeSpan.Zero);
    private static readonly string[] Studiable = ["Grammar", "Vocabulary", "Reading"];

    private static SkillMastery Skill(string skill, decimal? score = null, decimal confidence = 0m, string? band = null, double? daysAgo = null,
        MasteryStatus? status = null, int evidence = 1, double bandDaysAgo = 1)
    {
        var s = status ?? (score is null ? MasteryStatus.NoData : confidence < 0.3m ? MasteryStatus.Emerging
            : score >= 0.7m && confidence >= 0.6m ? MasteryStatus.Solid : MasteryStatus.Developing);
        return new SkillMastery(skill, s, score, confidence, score is null && daysAgo is null ? 0 : evidence,
            daysAgo is { } d ? Now.AddDays(-d) : null,
            band is null ? null : new MeasuredLevel(band, "Placement", Now.AddDays(-bandDaysAgo)));
    }

    private static CompanionState State(params SkillMastery[] known) =>
        new(CompanionSkills.All.Select(name => known.FirstOrDefault(s => s.Skill == name) ??
            new SkillMastery(name, MasteryStatus.NoData, null, 0m, 0, null, null)).ToList(), null, null);

    private static RecommendationInput Input(CompanionState? state = null, bool result = true, bool open = false, bool cooling = false,
        string[]? targets = null, string[]? studiable = null, WeakDetail[]? details = null) =>
        new(state ?? CompanionState.Empty, result, open, cooling, targets ?? [], studiable ?? Studiable, details ?? [], Now);

    private static (RecommendationKind Kind, RecommendationReason Reason, string? Skill)[] Plan(RecommendationInput input) =>
        RecommendationPlanner.Plan(input).Select(r => (r.Kind, r.Reason, r.Skill)).ToArray();

    // ---- the worked examples of the plan

    [Fact]
    public void ANewStudent_GetsPlacementAndAnEasyWarmup()
    {
        var plan = Plan(Input(result: false));

        Assert.Equal(
            [(RecommendationKind.Placement, RecommendationReason.PlacementNeeded, (string?)null),
             (RecommendationKind.Warmup, RecommendationReason.FirstSteps, "Grammar")], plan);
    }

    [Fact]
    public void AStudentWhoJustFinishedPlacement_PractisesTheirLowestLevel()
    {
        // One placement is at most a third of full confidence, so no skill can be ranked yet: the lowest measured level decides.
        var state = State(Skill("Grammar", 0.9m, 0.33m, "C2", 0), Skill("Reading", 0.9m, 0.33m, "C2", 0), Skill("Vocabulary", 0.8m, 0.33m, "C1", 0));

        var plan = Plan(Input(state));

        Assert.Equal([(RecommendationKind.Practice, RecommendationReason.LowestLevel, (string?)"Vocabulary")], plan);
    }

    [Fact]
    public void AGoalSkillLeftAloneForADays_IsOfferedAfterTheMainRecommendation()
    {
        var state = State(Skill("Grammar", 0.5m, 0.7m, "B1", 1), Skill("Vocabulary", 0.8m, 0.7m, "B1", 1), Skill("Reading", 0.8m, 0.7m, "B1", 9));

        var plan = Plan(Input(state, targets: ["Reading"]));

        Assert.Equal(
            [(RecommendationKind.Practice, RecommendationReason.WeakestSkill, (string?)"Grammar"),
             (RecommendationKind.Practice, RecommendationReason.SkillIdle, "Reading")], plan);
    }

    [Fact]
    public void WhenPlacementCouldNotSetALevelForOneSkill_PlacementIsOfferedAgainAfterTheMainPractice()
    {
        var state = State(Skill("Grammar", 0.4m, 0.7m, "A2", 1), Skill("Vocabulary", 0.6m, 0.7m, "B1", 1), Skill("Reading", 0.3m, 0.2m, band: null, daysAgo: 1));

        var plan = Plan(Input(state));

        Assert.Equal(RecommendationReason.PlacementRecheck, plan.Single(p => p.Kind == RecommendationKind.Placement).Reason);
        Assert.Equal(RecommendationKind.Practice, plan[0].Kind);
    }

    [Fact]
    public void WhenEverySkillIsSolidAndFresh_TheLowestMeasuredLevelIsStillOffered()
    {
        var state = State(Skill("Grammar", 0.9m, 0.9m, "B2", 1), Skill("Vocabulary", 0.9m, 0.9m, "B2", 5), Skill("Reading", 0.9m, 0.9m, "B2", 3));

        var plan = Plan(Input(state));

        // The weakest skill is solid, so it is not "weakest"; every level is the same, so the first skill of the companion is the lowest.
        Assert.Equal([(RecommendationKind.Practice, RecommendationReason.LowestLevel, (string?)"Grammar")], plan.Take(1).ToArray());
    }

    [Fact]
    public void WhenNothingElseQualifies_TheSkillTouchedLeastRecentlyIsKeptSharp()
    {
        // Solid, no measured level (so no "lowest level"), no goals, a fresh placement elsewhere: only the filler is left.
        var state = State(Skill("Grammar", 0.9m, 0.9m, band: null, daysAgo: 1), Skill("Vocabulary", 0.9m, 0.9m, band: null, daysAgo: 6), Skill("Reading", 0.9m, 0.9m, band: null, daysAgo: 3));

        var plan = Plan(Input(state, result: true, cooling: true));

        Assert.Equal([(RecommendationKind.Practice, RecommendationReason.KeepSharp, (string?)"Vocabulary")], plan);
    }

    // ---- priority and the placement rules

    [Fact]
    public void AnOpenPlacement_IsContinuedFirst_AndNeverOfferedTwice()
    {
        var state = State(Skill("Grammar", 0.4m, 0.7m, "A2", 1), Skill("Vocabulary", 0.6m, 0.7m, "B1", 1), Skill("Reading", 0.3m, 0.2m, band: null, daysAgo: 1));

        var plan = Plan(Input(state, open: true));

        Assert.Equal((RecommendationKind.Placement, RecommendationReason.PlacementInProgress, (string?)null), plan[0]);
        Assert.Single(plan, p => p.Kind == RecommendationKind.Placement);
    }

    [Fact]
    public void WithNoResultYet_PlacementComesBeforeAGoalSkillThatHasNeverBeenTouched()
    {
        var plan = Plan(Input(result: false, targets: ["Reading"]));

        Assert.Equal(RecommendationReason.PlacementNeeded, plan[0].Reason);
        Assert.Contains(plan, p => p.Reason == RecommendationReason.SkillIdle && p.Skill == "Reading");
    }

    [Fact]
    public void DuringTheWaitAfterAResult_PlacementIsNeverRecommended()
    {
        var state = State(Skill("Grammar", 0.4m, 0.7m, "A2", 1), Skill("Vocabulary", 0.6m, 0.7m, "B1", 1), Skill("Reading", 0.3m, 0.2m, band: null, daysAgo: 1));

        Assert.DoesNotContain(Plan(Input(state, cooling: true)), p => p.Kind == RecommendationKind.Placement);
    }

    [Fact]
    public void ANewestLevelOlderThanTheLimit_IsStale_AndAFreshOneIsNot()
    {
        SkillMastery[] Measured(double daysAgo) => [Skill("Grammar", 0.9m, 0.9m, "B2", 1, bandDaysAgo: daysAgo), Skill("Vocabulary", 0.9m, 0.9m, "B2", 1, bandDaysAgo: daysAgo + 20), Skill("Reading", 0.9m, 0.9m, "B2", 1, bandDaysAgo: daysAgo + 20)];

        Assert.Contains(Plan(Input(State(Measured(15)))), p => p.Reason == RecommendationReason.PlacementStale);
        Assert.DoesNotContain(Plan(Input(State(Measured(13)))), p => p.Kind == RecommendationKind.Placement);
    }

    // ---- practice rules

    [Fact]
    public void TheWeakestSkillNeedsEnoughConfidenceToBeNamed()
    {
        var state = State(Skill("Grammar", 0.1m, 0.59m, "B1", 1), Skill("Vocabulary", 0.5m, 0.6m, "B1", 1), Skill("Reading", 0.9m, 0.9m, "B1", 1));

        var plan = Plan(Input(state));

        Assert.Equal((RecommendationKind.Practice, RecommendationReason.WeakestSkill, (string?)"Vocabulary"), plan[0]);
    }

    [Fact]
    public void ASolidWeakestSkill_IsNotPractisedAsTheWeakest()
    {
        var state = State(Skill("Grammar", 0.8m, 0.7m, "B1", 1), Skill("Vocabulary", 0.9m, 0.9m, "B1", 1), Skill("Reading", 0.9m, 0.9m, "B1", 1));

        Assert.DoesNotContain(Plan(Input(state)), p => p.Reason == RecommendationReason.WeakestSkill);
    }

    [Fact]
    public void ASkillWithNoQuestionsToStudy_IsNeverOffered_AndListeningIsNeverStudiable()
    {
        var state = State(Skill("Grammar", 0.2m, 0.9m, "A2", 1), Skill("Vocabulary", 0.6m, 0.9m, "B1", 1), Skill("Listening", 0.05m, 0.9m, "A1", 1), Skill("Speaking", 0.01m, 0.9m, daysAgo: 1));

        var plan = Plan(Input(state, studiable: ["Vocabulary", "Reading"], targets: ["Listening", "Speaking"]));

        Assert.All(plan.Where(p => p.Kind == RecommendationKind.Practice), p => Assert.Contains(p.Skill, new[] { "Vocabulary", "Reading" }));
        Assert.DoesNotContain(plan, p => p.Skill is "Listening" or "Speaking" or "Grammar");
    }

    [Fact]
    public void NothingToStudy_GivesNoPracticeAtAll()
    {
        var state = State(Skill("Grammar", 0.2m, 0.9m, "A2", 1), Skill("Vocabulary", 0.6m, 0.9m, "B1", 1), Skill("Reading", 0.6m, 0.9m, "B1", 1));

        Assert.Empty(Plan(Input(state, studiable: [], cooling: true)));
    }

    [Fact]
    public void LowestLevelTies_AreSettledByTheOrderOfTheCompanion_ThenByScore()
    {
        var sameBand = State(Skill("Reading", 0.5m, 0.3m, "B1", 1), Skill("Grammar", 0.5m, 0.3m, "B1", 1), Skill("Vocabulary", 0.5m, 0.3m, "B1", 1));
        var lowerScore = State(Skill("Reading", 0.5m, 0.3m, "B1", 1), Skill("Grammar", 0.7m, 0.3m, "B1", 1), Skill("Vocabulary", 0.3m, 0.3m, "B1", 1));

        Assert.Equal("Grammar", RecommendationPlanner.Plan(Input(sameBand))[0].Skill);
        Assert.Equal("Vocabulary", RecommendationPlanner.Plan(Input(lowerScore))[0].Skill);
    }

    [Fact]
    public void IdleGoalSkills_AreListedLongestIdleFirst_AndNeverTouchedOnesAreLongest()
    {
        // Reading has the lowest level, so it is the main practice; the two goal skills left alone come after it.
        var state = State(Skill("Grammar", 0.9m, 0.9m, "B1", 20), Skill("Vocabulary", 0.9m, 0.9m, "B1", 8), Skill("Reading", 0.9m, 0.9m, "A1", 1));

        var plan = RecommendationPlanner.Plan(Input(state, targets: ["Vocabulary", "Grammar", "Reading"], cooling: true));

        Assert.Equal(["Grammar", "Vocabulary"], plan.Where(p => p.Reason == RecommendationReason.SkillIdle).Select(p => p.Skill));
    }

    // ---- weak points

    [Fact]
    public void AWeakPoint_IsNamedOnThePractice_OnlyWhenTheStudentAnsweredEnoughOnIt()
    {
        var state = State(Skill("Grammar", 0.4m, 0.7m, "A2", 1), Skill("Vocabulary", 0.9m, 0.9m, "B1", 1), Skill("Reading", 0.9m, 0.9m, "B1", 1));

        var named = RecommendationPlanner.Plan(Input(state, details: [new("Grammar", "First conditional", 0.2m, 4), new("Grammar", "Past simple", 0.1m, 2), new("Grammar", "Articles", 0.7m, 9), new("Vocabulary", "Idioms", 0.0m, 9)]));
        var none = RecommendationPlanner.Plan(Input(state, details: [new("Grammar", "Past simple", 0.1m, 2)]));

        Assert.Equal("First conditional", named[0].DetailTag);
        Assert.Null(none[0].DetailTag);
    }

    // ---- shape of the answer

    [Fact]
    public void AtMostThreeItems_NeverTheSameKindForTheSameSkillTwice()
    {
        var state = State(Skill("Grammar", 0.2m, 0.9m, "A2", 30), Skill("Vocabulary", 0.3m, 0.9m, "A2", 30), Skill("Reading", 0.4m, 0.9m, band: null, daysAgo: 30));

        var plan = RecommendationPlanner.Plan(Input(state, targets: ["Grammar", "Vocabulary", "Reading"]));

        Assert.True(plan.Count <= 3);
        Assert.Equal(plan.Count, plan.Select(p => (p.Kind, p.Skill)).Distinct().Count());
    }

    [Fact]
    public void Minutes_AreThoseOfThePolicy()
    {
        var plan = RecommendationPlanner.Plan(Input(result: false));

        Assert.Equal(20, plan.Single(p => p.Kind == RecommendationKind.Placement).Minutes);
        Assert.Equal(5, plan.Single(p => p.Kind == RecommendationKind.Warmup).Minutes);
        var practice = RecommendationPlanner.Plan(Input(State(Skill("Grammar", 0.2m, 0.9m, "A2", 1), Skill("Vocabulary", 0.9m, 0.9m, "B1", 1), Skill("Reading", 0.9m, 0.9m, "B1", 1))));
        Assert.Equal(10, practice[0].Minutes);
    }

    [Fact]
    public void TheSameInput_GivesTheSameAnswer_WhateverTheOrderOfTheLists()
    {
        var state = State(Skill("Grammar", 0.3m, 0.9m, "A2", 12), Skill("Vocabulary", 0.3m, 0.9m, "A2", 12), Skill("Reading", 0.5m, 0.9m, "B1", 12));
        var a = RecommendationPlanner.Plan(Input(state, targets: ["Reading", "Grammar"], studiable: ["Reading", "Grammar", "Vocabulary"]));
        var b = RecommendationPlanner.Plan(Input(state, targets: ["Grammar", "Reading"], studiable: ["Vocabulary", "Grammar", "Reading"]));
        var c = RecommendationPlanner.Plan(Input(state, targets: ["Reading", "Grammar"], studiable: ["Reading", "Grammar", "Vocabulary"]));

        Assert.Equal(a, b);
        Assert.Equal(a, c);
    }

    [Fact]
    public void ACustomPolicy_ChangesTheNumbers()
    {
        var state = State(Skill("Grammar", 0.9m, 0.9m, "B1", 3), Skill("Vocabulary", 0.9m, 0.9m, "B1", 1), Skill("Reading", 0.9m, 0.9m, "B1", 1));

        var plan = RecommendationPlanner.Plan(Input(state, targets: ["Grammar"], cooling: true), RecommendationPolicy.Default with { SkillIdleDays = 3, MaxItems = 1 });

        Assert.Single(plan);
        Assert.Equal(RecommendationReason.LowestLevel, plan[0].Reason);
    }

    [Fact]
    public void WhenSkillMastersPlacementCeiling_PlacementRetakeComesFirstWithSkillNamed()
    {
        var state = State(Skill("Grammar", 0.9m, 0.9m, "PreA1", 1), Skill("Vocabulary", 0.85m, 0.9m, "PreA1", 1), Skill("Reading", 0.6m, 0.7m, "PreA1", 1));
        var input = Input(state, cooling: false) with { CeilingReadySkills = ["Vocabulary"] };

        var plan = RecommendationPlanner.Plan(input);

        Assert.Equal(RecommendationKind.Placement, plan[0].Kind);
        Assert.Equal(RecommendationReason.PracticeCeilingReached, plan[0].Reason);
        Assert.Equal("Vocabulary", plan[0].DetailTag);
        Assert.Single(plan, p => p.Kind == RecommendationKind.Placement);
    }

    [Fact]
    public void HigherCefrSkillWithLowerAccuracy_NeverBeatsStrictlyLowerCefrSkill()
    {
        // Grammar is still at PreA1 (placement-only confidence or solid at PreA1), while Reading is already A1 with lower accuracy.
        var placementOnlyLower = State(
            Skill("Grammar", 0.9m, 0.33m, "PreA1", 1),
            Skill("Vocabulary", 0.75m, 0.7m, "A1", 1),
            Skill("Reading", 0.45m, 0.75m, "A1", 1));
        var solidLower = State(
            Skill("Grammar", 0.85m, 0.8m, "PreA1", 1),
            Skill("Vocabulary", 0.75m, 0.7m, "A1", 1),
            Skill("Reading", 0.45m, 0.75m, "A1", 1));

        Assert.Equal((RecommendationKind.Practice, RecommendationReason.LowestLevel, (string?)"Grammar"), Plan(Input(placementOnlyLower))[0]);
        Assert.Equal((RecommendationKind.Practice, RecommendationReason.LowestLevel, (string?)"Grammar"), Plan(Input(solidLower))[0]);
    }

    [Fact]
    public void StrictlyLowerCefrSkillWithSufficientConfidence_IsNamedWeakestAheadOfHigherBand()
    {
        var state = State(
            Skill("Grammar", 0.65m, 0.7m, "PreA1", 1),
            Skill("Vocabulary", 0.8m, 0.8m, "A1", 1),
            Skill("Reading", 0.4m, 0.8m, "A1", 1));

        Assert.Equal((RecommendationKind.Practice, RecommendationReason.WeakestSkill, (string?)"Grammar"), Plan(Input(state))[0]);
    }

    [Fact]
    public void WhenSkillMastersCeilingDuringRetakeCooldown_UncappedSkillIsSuggestedInsteadOfPlacement()
    {
        var state = State(Skill("Grammar", 0.4m, 0.8m, "PreA1", 1), Skill("Vocabulary", 0.7m, 0.8m, "PreA1", 1), Skill("Reading", 0.8m, 0.8m, "PreA1", 1));
        var input = Input(state, cooling: true) with { CeilingReadySkills = ["Grammar"] };

        var plan = RecommendationPlanner.Plan(input);

        Assert.DoesNotContain(plan, p => p.Kind == RecommendationKind.Placement);
        Assert.Equal(RecommendationKind.Practice, plan[0].Kind);
        Assert.Equal("Vocabulary", plan[0].Skill);
    }

    // ---- a topic that keeps going wrong (plan 3.7, slice 3.1)

    private static WeakTopic Weak(string code, bool needsReview = true, double priority = 3, int said = 0, int saidLately = 0,
        int answered = 0, int correct = 0) =>
        new(LearningTopics.Find(code)!,
            said == 0 ? TopicSpeaking.None : new TopicSpeaking(said, saidLately, Now.AddDays(-2)),
            answered == 0 ? TopicAnswers.None : new TopicAnswers(answered, correct, Now.AddDays(-1)),
            TopicAnswers.None, TopicAnswers.None, TopicAnswers.None, needsReview, priority);

    private static RecommendationInput Ranked(params WeakTopic[] topics) =>
        Input(State(Skill("Grammar", 0.5m, 0.7m, "A2", 1), Skill("Vocabulary", 0.8m, 0.7m, "A2", 1), Skill("Reading", 0.8m, 0.7m, "A2", 1)))
            with { WeakTopics = topics };

    [Fact]
    public void ATopicSaidWrongAgainAndAgain_IsReviewedFirst_ThroughTheMistakeReview_WithTheNumbersBehindIt()
    {
        var plan = RecommendationPlanner.Plan(Ranked(Weak("grammar.past", said: 4, saidLately: 3, answered: 5, correct: 2)));

        var review = plan[0];
        Assert.Equal((RecommendationKind.Review, RecommendationReason.RecurringMistake, (string?)"Grammar", (string?)"grammar.past"),
            (review.Kind, review.Reason, review.Skill, review.DetailTag));
        var past = LearningTopics.Find("grammar.past")!;
        Assert.Equal(new RecommendationTopic(past.Code, past.NameEn, past.NameVi, 3, 5, 3, Now.AddDays(-1), ReviewTargets.MistakeReview),
            review.Topic);
        Assert.Equal((RecommendationKind.Practice, RecommendationReason.WeakestSkill, (string?)"Grammar"), (plan[1].Kind, plan[1].Reason, plan[1].Skill));
    }

    // Weak only in quizzes: there is no speaking mistake to review, so the topic is practised in self-study.
    [Fact]
    public void ATopicWeakOnlyInQuizzes_IsReviewedInSelfStudy() =>
        Assert.Equal(ReviewTargets.SelfStudy,
            RecommendationPlanner.Plan(Ranked(Weak("vocab.collocations", answered: 6, correct: 1)))[0].Topic!.Opens);

    [Fact]
    public void ATopicWeakOnlyInQuizzes_WhoseSkillSelfStudyCannotServe_IsNotOffered()
    {
        var input = Ranked(Weak("vocab.collocations", answered: 6, correct: 1)) with { StudiableSkills = ["Grammar", "Reading"] };

        Assert.DoesNotContain(RecommendationPlanner.Plan(input), r => r.Kind == RecommendationKind.Review);
    }

    [Fact]
    public void TheTopicWithTheHighestPriority_IsTheOneReviewed() =>
        Assert.Equal("grammar.present", RecommendationPlanner.Plan(Ranked(
            Weak("grammar.past", priority: 2, said: 2, saidLately: 2), Weak("grammar.present", priority: 5, said: 3, saidLately: 3)))[0].DetailTag);

    // A topic that does not need review yet, an "other" topic (it names no point to practise) and a sound (the spoken Fix it drill
    // practises sounds) are passed over.
    [Fact]
    public void TopicsThatDoNotNeedReview_OtherTopicsAndSounds_AreNotOffered() =>
        Assert.DoesNotContain(RecommendationPlanner.Plan(Ranked(
                Weak("grammar.past", needsReview: false, priority: 9, said: 1, saidLately: 1),
                Weak(LearningTopics.Find("grammar.other")!.Code, priority: 8, said: 3, saidLately: 3),
                Weak("sound./θ/", priority: 7, said: 3, saidLately: 3))),
            r => r.Kind == RecommendationKind.Review);

    [Fact]
    public void APlacementTestToFinish_StillComesBeforeAReview()
    {
        var plan = Plan(Ranked(Weak("grammar.past", said: 3, saidLately: 3)) with { PlacementInProgress = true });

        Assert.Equal([RecommendationKind.Placement, RecommendationKind.Review], plan.Take(2).Select(p => p.Kind));
    }
}
