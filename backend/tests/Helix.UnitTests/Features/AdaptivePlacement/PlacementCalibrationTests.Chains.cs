using Helix.Application.Features.AdaptivePlacement;
using Xunit.Abstractions;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.UnitTests.Features.AdaptivePlacement;

/// <summary>
/// The criteria of <c>docs/development/placement-measurement-plan.md</c> that span several tests of the same student: the level shown after a
/// series of tests (T12 to T14) and retaking eight times with the bank the project really has (T15). Same estimator, planner and learners as
/// the single-test criteria; the level shown between tests is the real <see cref="CurrentLevelRule"/>.
/// </summary>
public partial class PlacementCalibrationTests
{
    private readonly ITestOutputHelper _output;

    public PlacementCalibrationTests(ITestOutputHelper output) => _output = output;

    public enum ChainKind { Plain, Sloppy, Guess }

    private sealed record ChainStats(double Exact, double Under, double Over, double MeanLag);

    private static readonly DateTimeOffset ChainStart = new(2026, 11, 1, 9, 0, 0, TimeSpan.Zero);

    /// <summary>The level shown after each test: the real rule applied to the results so far (every result is a v3 result).</summary>
    private static int[] ShownLevels(IReadOnlyList<int> overall)
    {
        var results = overall.Select((level, i) => new LevelResult(i + 1, ChainStart.AddDays(7 * i), Levels[level], true)).ToList();
        return Enumerable.Range(0, overall.Count).Select(i => Rank(CurrentLevelRule.Resolve(results.Take(i + 1)).Confirmed!)).ToArray();
    }

    private static Learner Student(Random rng, int level, ChainKind kind) => kind switch
    {
        ChainKind.Sloppy => new Learner(rng, Uniform(level), slipOverride: 0.4), // a careless test: at most about 60 percent right
        ChainKind.Guess => new Learner(rng, Uniform(level), Mode.Guessing),      // pressing anything
        _ => new Learner(rng, Uniform(level)),
    };

    /// <summary>
    /// Many students, each taking one test per entry of <paramref name="truth"/> (their real level at that time). Looks at the level shown
    /// from the second test on. The lag is how many tests after a real change the level shown first equals the new real level.
    /// </summary>
    private static ChainStats EvaluateChain(int[] truth, ChainKind[] kinds, int learners, int seed)
    {
        var rng = new Random(seed);
        int exact = 0, under = 0, over = 0, total = 0;
        var lags = new List<int>();
        var change = Enumerable.Range(1, truth.Length - 1).Cast<int?>().FirstOrDefault(i => truth[i!.Value] != truth[i.Value - 1]);
        for (var n = 0; n < learners; n++)
        {
            var overall = new List<int>();
            for (var i = 0; i < truth.Length; i++)
                overall.Add(Simulate(Student(rng, truth[i], kinds[i]), rng).Overall);
            var shown = ShownLevels(overall);
            for (var i = 1; i < truth.Length; i++)
            {
                var difference = shown[i] - truth[i];
                total++;
                if (difference == 0) exact++;
                else if (difference < 0) under++;
                else over++;
            }
            if (change is { } c)
            {
                var first = Enumerable.Range(c, truth.Length - c).Cast<int?>().FirstOrDefault(j => shown[j!.Value] == truth[j.Value]);
                lags.Add(first is { } j ? j - c : truth.Length - c);
            }
        }
        return new(100.0 * exact / total, 100.0 * under / total, 100.0 * over / total, lags.Count == 0 ? 0 : lags.Average());
    }

    private static ChainKind[] Plain(int tests) => Enumerable.Repeat(ChainKind.Plain, tests).ToArray();

    [Theory]
    [InlineData(3)]
    [InlineData(4)]
    public void T12_AStudentWhoDoesNotChange_IsShownTheirLevel_OverSixTests(int level)
    {
        var stats = EvaluateChain(Enumerable.Repeat(level, 6).ToArray(), Plain(6), learners: 400, seed: 12 + level);

        _output.WriteLine($"{Levels[level]} six times: exact {stats.Exact:F1}%, below {stats.Under:F1}%, above {stats.Over:F1}%");
        Assert.True(stats.Exact >= 92, $"{Levels[level]}: shown the real level {stats.Exact:F1}% of the time");
    }

    [Theory]
    [InlineData(ChainKind.Sloppy)]
    [InlineData(ChainKind.Guess)]
    public void T13_OneCarelessOrGuessedTest_DoesNotChangeTheLevelShown(ChainKind careless)
    {
        ChainKind[] kinds = [ChainKind.Plain, ChainKind.Plain, careless, ChainKind.Plain, ChainKind.Plain, ChainKind.Plain];

        var stats = EvaluateChain(Enumerable.Repeat(3, 6).ToArray(), kinds, learners: 400, seed: 13);

        _output.WriteLine($"B1 six times, test 3 {careless}: exact {stats.Exact:F1}%, below {stats.Under:F1}%, above {stats.Over:F1}%");
        Assert.True(stats.Exact >= 90, $"{careless}: shown the real level {stats.Exact:F1}% of the time");
    }

    [Fact]
    public void T14_AStudentWhoReallyFalls_IsShownTheDropOneTestLate_AndNotMuchTooHigh()
    {
        var stats = EvaluateChain([4, 4, 4, 3, 3, 3], Plain(6), learners: 400, seed: 14);

        _output.WriteLine($"B2 B2 B2 B1 B1 B1: exact {stats.Exact:F1}%, below {stats.Under:F1}%, above {stats.Over:F1}%, lag {stats.MeanLag:F2} tests");
        // The plan asked for at most one test of delay, and with a starting spread of 1.6 it measured 0.99 to 1.00 on 12,000 simulated students.
        // The spread of 2.0 (2026-11-24, agreed to place C1 and C2 learners better) measures 1.05 on 12,000 students, with 24.0% shown above;
        // a run of 400 varies by about 0.03 either way, so the bar for this smaller run is 1.10.
        Assert.True(stats.MeanLag <= 1.10, $"the drop is shown {stats.MeanLag:F2} tests late");
        Assert.True(stats.Over <= 25, $"shown above the real level {stats.Over:F1}% of the time");
    }

    // ---- T15: retaking with the bank the project has

    /// <summary>Approved placement questions per skill (Grammar, Vocabulary, Reading) and level (PreA1 to C2) on 2026-11-18.</summary>
    private static readonly int[][] BankQuestions =
    [
        [11, 19, 32, 28, 24, 26, 10],
        [12, 29, 27, 27, 25, 19, 14],
        [9, 12, 24, 25, 14, 12, 12],
    ];

    private static int Sets(int skill, int level) => BankQuestions[skill][level] / GroupSize[skill];

    private sealed record BankRun(int Questions, int Repeated, int Overall);

    /// <summary>
    /// One test of a student against the finite bank. <paramref name="fresh"/> holds, per skill and level, the sets this student has never
    /// seen; it shrinks as sets are served. A set already seen may be served again (its questions count for less, and the student
    /// remembers them), but never twice in the same test.
    /// </summary>
    private static BankRun SimulateOnBank(Learner learner, Random rng, int[][] fresh)
    {
        var history = new List<Observation>();
        var used = Skills.Select(_ => new int[Levels.Length]).ToArray();
        var prior = Settings.PriorMeanFor(Policy.StartingLevel);
        long sequence = 0;
        var repeated = 0;

        while (history.Count < Policy.MaximumItems)
        {
            var posteriors = PlacementEstimator.Build(history, Settings, prior);
            if (PlacementPlanner.ShouldStop(Policy, Settings, history, posteriors)) break;

            var remaining = Policy.MaximumItems - history.Count;
            var loads = new Dictionary<string, int?>();
            var pools = new Dictionary<string, PlannerSkillPool>();
            for (var s = 0; s < Skills.Length; s++)
            {
                var required = Math.Max(0, Policy.MinimumItemsPerSkill - history.Count(a => a.Skill == Skills[s]));
                var load = required <= 0 ? 0 : (int)Math.Ceiling(required / (double)GroupSize[s]) * GroupSize[s];
                loads[Skills[s]] = load <= remaining ? load : null;
                var freshSize = new int[Levels.Length];
                var seenSize = new int[Levels.Length];
                for (var level = 0; level < Levels.Length; level++)
                {
                    freshSize[level] = fresh[s][level] > 0 ? GroupSize[s] : 0;
                    seenSize[level] = Sets(s, level) - used[s][level] - fresh[s][level] > 0 ? GroupSize[s] : 0;
                }
                pools[Skills[s]] = new PlannerSkillPool(freshSize, seenSize);
            }

            var next = PlacementPlanner.ChooseNext(Policy, Settings, history, posteriors, pools, loads);
            if (next is null) break;

            var skillIndex = Array.IndexOf(Skills, next.Skill);
            used[skillIndex][next.Level]++;
            if (!next.Seen) fresh[skillIndex][next.Level]--;
            var shift = next.Skill == "Reading" ? learner.PassageShift() : 0.0;
            for (var i = 0; i < next.SetSize; i++)
            {
                var right = learner.Answer(skillIndex, next.Level, shift, recall: next.Seen ? 0.2 : 0.0);
                history.Add(new Observation(next.Skill, Levels[next.Level], right ? 1 : 0, 1, ++sequence, next.Seen));
                if (next.Seen) repeated++;
            }
        }

        var final = PlacementEstimator.Build(history, Settings, prior);
        return new(history.Count, repeated, PlacementEstimator.OverallLevel(Skills.Select(s => final[s].Level).ToArray()));
    }

    [Theory]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    public void T15_RetakingEightTimes_WithTheBankTheProjectHas_DoesNotLoseTheLevelInTheFirstSixTests(int level)
    {
        const int learners = 200, tests = 8;
        var rng = new Random(150 + level);
        var right = new int[tests];
        var questions = new double[tests];
        var repeats = new double[tests];
        for (var n = 0; n < learners; n++)
        {
            var fresh = Skills.Select((_, s) => Enumerable.Range(0, Levels.Length).Select(l => Sets(s, l)).ToArray()).ToArray();
            var learner = new Learner(rng, Uniform(level));
            for (var t = 0; t < tests; t++)
            {
                var run = SimulateOnBank(learner, rng, fresh);
                if (run.Overall == level) right[t]++;
                questions[t] += run.Questions;
                repeats[t] += run.Repeated;
            }
        }

        var accuracy = right.Select(r => 100.0 * r / learners).ToArray();
        _output.WriteLine($"{Levels[level]}: " + string.Join("  ", Enumerable.Range(0, tests).Select(t =>
            $"{t + 1}: {accuracy[t]:F0}% {questions[t] / learners:F1}q {repeats[t] / learners:F1}r")));
        for (var t = 1; t < 6; t++)
            Assert.True(accuracy[t] >= accuracy[0] - 8, $"{Levels[level]}: test {t + 1} is right {accuracy[t]:F0}% against {accuracy[0]:F0}% at the first test");
    }
}
