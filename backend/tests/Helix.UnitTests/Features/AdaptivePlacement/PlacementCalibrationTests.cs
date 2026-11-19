using Helix.Application.Features.AdaptivePlacement;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.UnitTests.Features.AdaptivePlacement;

/// <summary>
/// Runs the real estimator and planner against simulated learners and holds the results to the acceptance criteria of
/// <c>docs/development/placement-measurement-plan.md</c> (T1 to T16). The learners deliberately differ from the estimator's own model (other
/// slope, other guess rate, per-item difficulty noise, a shared shift per reading passage, slips), so passing is not a matter of the model
/// agreeing with itself. The bank is unlimited here; the seeds are fixed, so a run either always passes or always fails.
/// The response curve is an assumption until real data confirms it (see the plan's work package WP7).
/// </summary>
public partial class PlacementCalibrationTests
{
    private static readonly PlacementPolicyInput Policy = new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);
    private static readonly PlacementEstimatorSettings Settings = PlacementEstimatorSettings.Default;
    private static readonly int[] GroupSize = Skills.Select(s => s == "Reading" ? 3 : 1).ToArray();

    private enum Mode { Normal, AlwaysRight, AlwaysWrong, Guessing }

    private sealed class Learner
    {
        private readonly Random _rng;
        public double[] Levels { get; }
        public Mode Mode { get; }
        public double Slope, Guess, Slip, Offset;
        private const double ItemNoise = 0.35, PassageNoise = 0.3;

        public Learner(Random rng, double[] levels, Mode mode = Mode.Normal, double offset = 0.5, double slipOverride = -1)
        {
            _rng = rng; Levels = levels; Mode = mode; Offset = offset;
            Slope = 1.5 + 1.7 * rng.NextDouble();
            Guess = 0.2 + 0.1 * rng.NextDouble();
            Slip = slipOverride >= 0 ? slipOverride : 0.05 * rng.NextDouble();
        }

        private double Gaussian(double sd)
        {
            var u1 = 1.0 - _rng.NextDouble();
            return sd * Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * _rng.NextDouble());
        }

        public double PassageShift() => Gaussian(PassageNoise);

        /// <param name="recall">How much of the missing probability a question already seen once adds back: a student remembers it.</param>
        public bool Answer(int skillIndex, int level, double passageShift, double recall = 0.0)
        {
            switch (Mode)
            {
                case Mode.AlwaysRight: return true;
                case Mode.AlwaysWrong: return false;
                case Mode.Guessing: return _rng.NextDouble() < 0.25;
            }
            var shift = Gaussian(ItemNoise) + passageShift;
            var p = (Guess + (1 - Guess) / (1 + Math.Exp(-Slope * (Levels[skillIndex] - level + Offset - shift)))) * (1 - Slip);
            p += recall * (1 - p);
            return _rng.NextDouble() < p;
        }
    }

    private sealed record Run(int Questions, bool StoppedEarly, int Overall, int[] SkillLevels, List<int> Served);

    private static Run Simulate(Learner learner, Random rng, Func<int, bool>? forceWrong = null)
    {
        var history = new List<Observation>();
        var served = new List<int>();
        long sequence = 0;
        var early = false;
        var prior = Settings.PriorMeanFor(Policy.StartingLevel);

        while (true)
        {
            if (history.Count >= Policy.MaximumItems) break;
            var posteriors = PlacementEstimator.Build(history, Settings, prior);
            if (PlacementPlanner.ShouldStop(Policy, Settings, history, posteriors)) { early = true; break; }

            var remaining = Policy.MaximumItems - history.Count;
            var loads = new Dictionary<string, int?>();
            var pools = new Dictionary<string, PlannerSkillPool>();
            for (var i = 0; i < Skills.Length; i++)
            {
                var required = Math.Max(0, Policy.MinimumItemsPerSkill - history.Count(a => a.Skill == Skills[i]));
                var load = required <= 0 ? 0 : (int)Math.Ceiling(required / (double)GroupSize[i]) * GroupSize[i];
                loads[Skills[i]] = load <= remaining ? load : null;
                pools[Skills[i]] = new PlannerSkillPool(Enumerable.Repeat(GroupSize[i], 7).ToArray(), new int[7]);
            }

            var next = PlacementPlanner.ChooseNext(Policy, Settings, history, posteriors, pools, loads);
            if (next is null) break;

            var skillIndex = Array.IndexOf(Skills, next.Skill);
            var shift = next.Skill == "Reading" ? learner.PassageShift() : 0.0;
            for (var i = 0; i < next.SetSize; i++)
            {
                var right = learner.Answer(skillIndex, next.Level, shift);
                if (forceWrong is not null && forceWrong(history.Count)) right = false;
                history.Add(new Observation(next.Skill, Levels[next.Level], right ? 1 : 0, 1, ++sequence));
                served.Add(next.Level);
            }
        }

        var final = PlacementEstimator.Build(history, Settings, prior);
        var levels = Skills.Select(s => final[s].Level).ToArray();
        return new Run(history.Count, early, PlacementEstimator.OverallLevel(levels), levels, served);
    }

    private static double[] Uniform(int level) => [level, level, level];

    // The seven levels, many learners each. Computed once and shared by the tests that read it.
    private static readonly Lazy<Dictionary<int, List<Run>>> Table = new(() =>
    {
        var rng = new Random(20261118);
        var table = new Dictionary<int, List<Run>>();
        for (var level = 0; level < 7; level++)
            table[level] = Enumerable.Range(0, 500).Select(_ => Simulate(new Learner(rng, Uniform(level)), rng)).ToList();
        return table;
    });

    private static double Share(IEnumerable<Run> runs, Func<Run, bool> test) => 100.0 * runs.Count(test) / runs.Count();
    private static string Table_(Func<int, string> cell) => string.Join(", ", Enumerable.Range(0, 7).Select(l => $"{Levels[l]} {cell(l)}"));

    [Fact]
    public void T1_T2_T3_TheOverallLevelIsRightForMostLearners_AtEveryLevel()
    {
        var all = Table.Value.Values.SelectMany(r => r).ToList();
        var overall = Share(all, r => false);
        double total = 0;
        foreach (var (level, runs) in Table.Value) total += Share(runs, r => r.Overall == level);
        total /= 7;
        var report = Table_(l => $"{Share(Table.Value[l], r => r.Overall == l):F0}%");

        // Measured with 700 learners per level and three seeds: 78 to 79% (the plan's Python simulation says 81%). The bar leaves room for the
        // sampling noise of one seed (about half a point per 3,500 learners).
        Assert.True(total >= 76, $"overall exact {total:F1}% ({report})");
        foreach (var level in Enumerable.Range(1, 4))
            Assert.True(Share(Table.Value[level], r => r.Overall == level) >= 78, $"{Levels[level]}: {report}");
        // C1 sits near the top of the scale, where a learner is told apart from C2 with less certainty: a lower bar (the plan's T2).
        Assert.True(Share(Table.Value[5], r => r.Overall == 5) >= 75, $"C1: {report}");
        // The bottom level can only be missed upwards, and a test that stops as soon as every skill is settled gives a floor learner 64 to 66%.
        Assert.True(Share(Table.Value[0], r => r.Overall == 0) >= 60, $"PreA1: {report}");
        Assert.True(Share(Table.Value[6], r => r.Overall == 6) >= 45, $"C2: {report}");
    }

    [Fact]
    public void T4_T5_NobodyIsFarOff_AndOverEstimatingIsRare()
    {
        var all = Table.Value.SelectMany(kv => kv.Value.Select(r => (Level: kv.Key, Run: r))).ToList();
        var withinOne = 100.0 * all.Count(x => Math.Abs(x.Run.Overall - x.Level) <= 1) / all.Count;
        var over = 100.0 * all.Count(x => x.Run.Overall > x.Level) / all.Count;

        Assert.True(withinOne >= 98, $"within one level {withinOne:F1}%");
        Assert.True(over <= 10, $"above the true level {over:F1}%");
    }

    [Fact]
    public void T6_TheTestIsShorterThanTheMaximum_AndMostlyStopsEarly()
    {
        var all = Table.Value.Values.SelectMany(r => r).ToList();
        var average = all.Average(r => r.Questions);
        var early = Share(all, r => r.StoppedEarly);

        Assert.True(average <= 36, $"average {average:F1} questions");
        Assert.True(early >= 75, $"stopped early {early:F0}%");
        Assert.All(all, r => Assert.InRange(r.Questions, Policy.MinimumItems, Policy.MaximumItems));
    }

    [Fact]
    public void T7_AnswersAllRight_ReachTheTopLevel_Quickly()
    {
        var rng = new Random(7);
        var runs = Enumerable.Range(0, 100).Select(_ => Simulate(new Learner(rng, Uniform(6), Mode.AlwaysRight), rng)).ToList();

        Assert.All(runs, r => Assert.Equal(6, r.Overall));
        Assert.True(runs.Average(r => r.Questions) <= 36, $"{runs.Average(r => r.Questions):F1} questions");
    }

    [Fact]
    public void T8_TheRealTestOf18November_AllRightExceptTheFirstQuestion_NowShowsTheTopOfTheScale()
    {
        // Every answer right except the very first one, which was an ambiguous question.
        var rng = new Random(8);
        var runs = Enumerable.Range(0, 100).Select(_ => Simulate(new Learner(rng, Uniform(6), Mode.AlwaysRight), rng, forceWrong: n => n == 0)).ToList();

        Assert.True(Share(runs, r => r.Overall >= 5) >= 95, string.Join(",", runs.GroupBy(r => r.Overall).Select(g => $"{Levels[g.Key]}={g.Count()}")));
        Assert.All(runs, r => Assert.True(r.Questions <= Policy.MaximumItems));
    }

    [Fact]
    public void T9_AnswersAllWrong_ArePlacedAtTheBottom_WithoutAskingForTheWholeTest()
    {
        var rng = new Random(9);
        var runs = Enumerable.Range(0, 100).Select(_ => Simulate(new Learner(rng, Uniform(0), Mode.AlwaysWrong), rng)).ToList();

        Assert.All(runs, r => Assert.Equal(0, r.Overall));
        Assert.True(runs.Average(r => r.Questions) <= 30, $"{runs.Average(r => r.Questions):F1} questions");
    }

    [Fact]
    public void T10_Guessing_IsPlacedAtTheBottom_AndMostlyStopsEarly()
    {
        var rng = new Random(10);
        var runs = Enumerable.Range(0, 200).Select(_ => Simulate(new Learner(rng, Uniform(0), Mode.Guessing), rng)).ToList();

        Assert.True(Share(runs, r => r.Overall <= 1) >= 95, string.Join(",", runs.GroupBy(r => r.Overall).Select(g => $"{Levels[g.Key]}={g.Count()}")));
        Assert.True(Share(runs, r => r.StoppedEarly) >= 60, $"{Share(runs, r => r.StoppedEarly):F0}% stopped early");
    }

    [Fact]
    public void T11_MostQuestionsAreServedNearTheLearnersLevel()
    {
        foreach (var level in new[] { 2, 3, 4 })
        {
            var served = Table.Value[level].SelectMany(r => r.Served).ToList();
            var near = 100.0 * served.Count(l => Math.Abs(l - level) <= 1) / served.Count;
            Assert.True(near >= 90, $"{Levels[level]}: {near:F0}% of questions within one level");
        }
    }

    [Fact]
    public void MixedSkills_GetTheRoundedAverage()
    {
        var rng = new Random(12);
        // (Grammar, Vocabulary, Reading) = (B2, B1, A2) averages B1; (C1, C1, B1) averages 4.33, which is B2.
        var first = Enumerable.Range(0, 200).Select(_ => Simulate(new Learner(rng, [4, 3, 2]), rng)).ToList();
        var second = Enumerable.Range(0, 200).Select(_ => Simulate(new Learner(rng, [5, 5, 3]), rng)).ToList();

        Assert.True(Share(first, r => r.Overall == 3) >= 80, $"B2/B1/A2 -> B1 {Share(first, r => r.Overall == 3):F0}%");
        Assert.True(Share(second, r => r.Overall == 4) >= 75, $"C1/C1/B1 -> B2 {Share(second, r => r.Overall == 4):F0}%");
    }

    [Theory]
    [InlineData(6, 0, 6)]
    [InlineData(0, 6, 0)]
    public void FarApartSkills_DoNotMakeTheTestRunToItsMaximum(int grammar, int vocabulary, int reading)
    {
        // Found on a real database: two skills at the top and one at the bottom. The skill at the bottom is known after a few answers, and
        // the test kept asking about the other two until the budget forced the third. Every skill below its minimum or not yet known closely
        // enough comes first, so the test ends when the last of them is settled.
        var rng = new Random(21);
        var runs = Enumerable.Range(0, 200).Select(_ => Simulate(new Learner(rng, [grammar, vocabulary, reading]), rng)).ToList();

        var average = runs.Average(r => r.Questions);
        var early = Share(runs, r => r.StoppedEarly);
        Assert.True(average <= 36, $"average {average:F1} questions");
        Assert.True(early >= 70, $"stopped early {early:F0}%");
    }

    [Theory]
    [InlineData(0.2)]
    [InlineData(0.8)]
    public void T16_ADifficultyAssumptionThatIsOffByAThirdOfALevel_ShiftsTheResultByLessThanThat(double trueOffset)
    {
        var rng = new Random(16);
        var errors = new List<int>();
        for (var level = 0; level < 7; level++)
            for (var i = 0; i < 150; i++)
                errors.Add(Simulate(new Learner(rng, Uniform(level), offset: trueOffset), rng).Overall - level);

        var mean = errors.Average();
        Assert.True(Math.Abs(mean) <= 0.3, $"mean error {mean:F2} levels with the true offset {trueOffset}");
    }

    [Fact]
    public void ASlipOnAnEasyQuestion_DoesNotDragAStrongLearnerDown()
    {
        var rng = new Random(18);
        var runs = Enumerable.Range(0, 100).Select(_ => Simulate(new Learner(rng, Uniform(5), Mode.AlwaysRight), rng, forceWrong: n => n is 0 or 1)).ToList();

        Assert.True(Share(runs, r => r.Overall >= 4) >= 95);
    }
}
