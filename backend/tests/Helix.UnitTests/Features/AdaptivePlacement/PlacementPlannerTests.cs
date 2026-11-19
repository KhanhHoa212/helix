using Helix.Application.Features.AdaptivePlacement;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.UnitTests.Features.AdaptivePlacement;

public class PlacementPlannerTests
{
    private static readonly PlacementEstimatorSettings S = PlacementEstimatorSettings.Default;
    private static PlacementPolicyInput Policy(int min = 24, int max = 40, int perSkill = 8) =>
        new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], min, max, perSkill, 30, 1, 4, 75, 50, 3);

    private static readonly Dictionary<string, int?> NoLoad = Skills.ToDictionary(s => s, _ => (int?)0);

    private static PlannerSkillPool Everywhere(int size) => new(Enumerable.Repeat(size, 7).ToArray(), new int[7]);
    private static PlannerSkillPool Nowhere() => new(new int[7], new int[7]);

    private static Dictionary<string, PlannerSkillPool> Pools(PlannerSkillPool grammar, PlannerSkillPool vocabulary, PlannerSkillPool reading) =>
        new() { ["Grammar"] = grammar, ["Vocabulary"] = vocabulary, ["Reading"] = reading };

    private static IReadOnlyList<Observation> Answers(string skill, string level, int count, bool right, long from = 1) =>
        Enumerable.Range(0, count).Select(i => new Observation(skill, level, right ? 1 : 0, 1, from + i)).ToArray();

    private static IReadOnlyDictionary<string, SkillPosterior> Build(IReadOnlyList<Observation> history) =>
        PlacementEstimator.Build(history, S, 2.5);

    // ---- stopping

    [Fact]
    public void ShouldStop_NotBeforeTheMinimumNumberOfQuestions()
    {
        var history = Answers("Grammar", "A2", 8, false).Concat(Answers("Vocabulary", "A2", 8, false, 100)).Concat(Answers("Reading", "A2", 6, false, 200)).ToArray();

        Assert.False(PlacementPlanner.ShouldStop(Policy(min: 24), S, history, Build(history)));
    }

    [Fact]
    public void ShouldStop_NotWhileASkillHasTooFewQuestions()
    {
        // 30 answers in all, all certain, but Reading has none.
        var history = Answers("Grammar", "PreA1", 15, false).Concat(Answers("Vocabulary", "PreA1", 15, false, 100)).ToArray();

        Assert.False(PlacementPlanner.ShouldStop(Policy(), S, history, Build(history)));
    }

    [Fact]
    public void ShouldStop_NotWhileASkillIsStillUncertain()
    {
        var history = Answers("Grammar", "B1", 8, true).Concat(Answers("Vocabulary", "B1", 8, true, 100)).Concat(Answers("Reading", "B1", 8, false, 200)).ToArray();
        var built = Build(history);

        // Every rule is met except certainty: stop only when all three skills are within the threshold.
        Assert.Equal(built.Values.All(p => p.Sd <= S.StopSd), PlacementPlanner.ShouldStop(Policy(), S, history, built));
        Assert.False(PlacementPlanner.ShouldStop(Policy(), S with { StopSd = 0.12 }, history, built));
    }

    [Fact]
    public void ShouldStop_WhenEverySkillIsPinnedAtTheBottom()
    {
        var history = Answers("Grammar", "PreA1", 10, false).Concat(Answers("Vocabulary", "PreA1", 10, false, 100)).Concat(Answers("Reading", "PreA1", 9, false, 200)).ToArray();

        Assert.True(PlacementPlanner.ShouldStop(Policy(), S, history, Build(history)));
    }

    // ---- choosing

    [Fact]
    public void ChooseNext_StartsWithTheFirstSkillAndAQuestionNearTheStartingLevel()
    {
        var pools = Pools(Everywhere(1), Everywhere(1), Everywhere(3));

        var next = PlacementPlanner.ChooseNext(Policy(), S, [], Build([]), pools, NoLoad);

        Assert.NotNull(next);
        Assert.Equal("Grammar", next.Skill);
        Assert.InRange(next.Level, 2, 3);
        Assert.False(next.Seen);
    }

    [Fact]
    public void ChooseNext_AsksAboutTheSkillItKnowsLeast()
    {
        // Grammar and Vocabulary are settled at the top, Reading has not been asked at all.
        var history = Answers("Grammar", "C2", 8, true).Concat(Answers("Vocabulary", "C2", 8, true, 100)).ToArray();

        var next = PlacementPlanner.ChooseNext(Policy(), S, history, Build(history), Pools(Everywhere(1), Everywhere(1), Everywhere(3)), NoLoad);

        Assert.Equal("Reading", next!.Skill);
    }

    [Fact]
    public void ChooseNext_ServesASkillBelowItsMinimum_BeforeSkillsAlreadySettled()
    {
        // Grammar and Reading are known closely, and Vocabulary too (six answers, all wrong, are enough to be sure) but it has only
        // six of its eight questions. Reading has the largest uncertainty of the three, yet it is settled: Vocabulary is asked about.
        var history = Answers("Grammar", "C2", 12, true).Concat(Answers("Vocabulary", "PreA1", 6, false, 100)).Concat(Answers("Reading", "C2", 12, true, 200)).ToArray();
        var built = Build(history);
        Assert.All(new[] { "Grammar", "Vocabulary", "Reading" }, skill => Assert.True(built[skill].Sd <= S.StopSd, $"{skill} {built[skill].Sd}"));
        Assert.True(built["Reading"].Sd > built["Vocabulary"].Sd);

        var next = PlacementPlanner.ChooseNext(Policy(), S, history, built, Pools(Everywhere(1), Everywhere(1), Everywhere(3)), NoLoad);

        Assert.Equal("Vocabulary", next!.Skill);
    }

    [Fact]
    public void ChooseNext_StillAsksTheLeastCertainSkillFirst_WhenSeveralStandInTheWay()
    {
        // Grammar has too few questions, Reading is uncertain, Vocabulary is settled. Of the two in the way, the less certain goes first.
        var history = Answers("Grammar", "C2", 3, true).Concat(Answers("Vocabulary", "C2", 12, true, 100)).Concat(Answers("Reading", "B1", 8, true, 200).Take(4)).ToArray();
        var built = Build(history);
        var leastCertain = built["Grammar"].Sd >= built["Reading"].Sd ? "Grammar" : "Reading";

        var next = PlacementPlanner.ChooseNext(Policy(), S, history, built, Pools(Everywhere(1), Everywhere(1), Everywhere(1)), NoLoad);

        Assert.Equal(leastCertain, next!.Skill);
    }

    [Fact]
    public void ChooseNext_ClimbsAfterRightAnswers_AndDescendsAfterWrongOnes()
    {
        // Only Grammar can be served here, so the two choices are about the same skill.
        var pools = Pools(Everywhere(1), Nowhere(), Nowhere());
        var strong = Answers("Grammar", "B1", 4, true);
        var weak = Answers("Grammar", "B1", 4, false);

        var up = PlacementPlanner.ChooseNext(Policy(), S, strong, Build(strong), pools, NoLoad)!;
        var down = PlacementPlanner.ChooseNext(Policy(), S, weak, Build(weak), pools, NoLoad)!;

        Assert.Equal("Grammar", up.Skill);
        Assert.True(up.Level > down.Level, $"{up.Level} vs {down.Level}");
        Assert.True(up.Level >= Rank("B2") && down.Level <= Rank("A2"), $"{up.Level} vs {down.Level}");
    }

    [Fact]
    public void ChooseNext_NeverServesASetBiggerThanTheBudgetThatIsLeft()
    {
        // Two questions left: a three-question passage does not fit, so Reading cannot be served and a single-question skill is.
        var history = Answers("Grammar", "B1", 13, true).Concat(Answers("Vocabulary", "B1", 12, true, 100)).Concat(Answers("Reading", "B1", 12, true, 200)).ToArray();

        var next = PlacementPlanner.ChooseNext(Policy(), S, history, Build(history), Pools(Everywhere(1), Everywhere(1), Everywhere(3)), NoLoad);

        Assert.NotNull(next);
        Assert.NotEqual("Reading", next.Skill);
        Assert.True(next.SetSize <= 2);
    }

    [Fact]
    public void ChooseNext_ReturnsNothingWhenTheBudgetIsSpent()
    {
        var history = Answers("Grammar", "B1", 40, true);

        Assert.Null(PlacementPlanner.ChooseNext(Policy(), S, history, Build(history), Pools(Everywhere(1), Everywhere(1), Everywhere(3)), NoLoad));
    }

    [Fact]
    public void ChooseNext_ReturnsNothingWhenTheBankIsEmpty() =>
        Assert.Null(PlacementPlanner.ChooseNext(Policy(), S, [], Build([]), Pools(Nowhere(), Nowhere(), Nowhere()), NoLoad));

    [Fact]
    public void ChooseNext_SkipsASkillWhenAnotherCannotReachItsMinimumAnyMore()
    {
        var loads = new Dictionary<string, int?> { ["Grammar"] = 0, ["Vocabulary"] = null, ["Reading"] = 0 };

        var next = PlacementPlanner.ChooseNext(Policy(), S, [], Build([]), Pools(Everywhere(1), Everywhere(1), Everywhere(3)), loads);

        // Only Vocabulary may be served: every other skill would leave it without the questions it still needs.
        Assert.Equal("Vocabulary", next!.Skill);
    }

    [Fact]
    public void ChooseNext_LeavesRoomForTheMinimumsOfTheOtherSkills()
    {
        // 36 answered, 4 left; Vocabulary and Reading still need 3 and 3 more, so Grammar has no room and is skipped.
        var history = Answers("Grammar", "B1", 36, true);
        var loads = new Dictionary<string, int?> { ["Grammar"] = 0, ["Vocabulary"] = 3, ["Reading"] = 3 };

        var next = PlacementPlanner.ChooseNext(Policy(), S, history, Build(history), Pools(Everywhere(1), Everywhere(1), Everywhere(3)), loads);

        Assert.NotNull(next);
        Assert.NotEqual("Grammar", next.Skill);
    }

    [Fact]
    public void ChooseNext_PrefersASetNotSeenBefore_WhenItTeachesAboutAsMuch()
    {
        var level = Rank("B1");
        var fresh = new int[7]; fresh[level] = 1;
        var seen = new int[7]; seen[level] = 1;
        var pools = Pools(new PlannerSkillPool(fresh, seen), Everywhere(1), Everywhere(3));

        var next = PlacementPlanner.ChooseNext(Policy(), S, [], Build([]), pools, NoLoad)!;

        Assert.Equal("Grammar", next.Skill);
        Assert.False(next.Seen);
    }

    [Fact]
    public void ChooseNext_ServesASeenSetAtTheRightLevel_RatherThanAnUnseenOneFarAway()
    {
        // The only unseen Grammar set is C2; the learner is near A2 to B1, where a seen set exists.
        var freshOnlyTop = new int[7]; freshOnlyTop[6] = 1;
        var seenMiddle = new int[7]; seenMiddle[Rank("B1")] = 1; seenMiddle[Rank("A2")] = 1;
        var pools = Pools(new PlannerSkillPool(freshOnlyTop, seenMiddle), Everywhere(1), Everywhere(3));

        var next = PlacementPlanner.ChooseNext(Policy(), S, [], Build([]), pools, NoLoad)!;

        Assert.Equal("Grammar", next.Skill);
        Assert.True(next.Seen);
        Assert.InRange(next.Level, 2, 3);
    }

    [Fact]
    public void ChooseNext_GivesTheSameAnswerForTheSameInput()
    {
        var history = Answers("Grammar", "B1", 3, true).Concat(Answers("Vocabulary", "B1", 2, false, 100)).ToArray();
        var pools = Pools(Everywhere(1), Everywhere(1), Everywhere(3));

        var a = PlacementPlanner.ChooseNext(Policy(), S, history, Build(history), pools, NoLoad);
        var b = PlacementPlanner.ChooseNext(Policy(), S, history, Build(history), pools, NoLoad);

        Assert.Equal(a, b);
    }
}
