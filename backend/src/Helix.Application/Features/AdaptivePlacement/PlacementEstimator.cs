namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// The numbers that decide how a placement answer moves the estimate of a learner's level (algorithm v3). They are stored in each
/// attempt's policy snapshot, so changing them never changes a test already in progress, and they are the only thing calibration with real
/// data has to touch. See <c>docs/development/placement-measurement-plan.md</c>, section 4.2.
/// </summary>
/// <param name="Guess">Chance to answer right by guessing (a four-option question).</param>
/// <param name="Slope">How sharply the chance of a right answer rises as the learner's level passes the question's level.</param>
/// <param name="Offset">Where "at level L" sits: with 0.5 a learner at level L answers about 80 percent of level-L questions right.</param>
/// <param name="Slip">Chance of a wrong answer to a question the learner could answer (a slip, or an ambiguous question).</param>
/// <param name="PriorSd">Spread of what is assumed about a learner before the first answer, around the policy's starting level. 2.0 since
/// 2026-11-24 (was 1.6): with about ten answers per skill a narrower start held learners far from the starting level back, above all C1 and
/// C2 (see docs/development/placement-measurement-plan.md, section 16).</param>
/// <param name="StopSd">Every skill must be at least this certain (standard deviation, in levels) before the test may stop early.</param>
/// <param name="SeenSetWeight">What a set the student has already seen is worth when the next set is chosen (an unseen set is worth 1).</param>
/// <param name="RepeatAnswerWeight">What an answer to a question seen before counts for in the estimate.</param>
/// <param name="FinalSd">A skill at least this certain counts as measured (Final evidence); less certain is only an estimate.</param>
public sealed record PlacementEstimatorSettings(
    double Guess = 0.25,
    double Slope = 2.0,
    double Offset = 0.5,
    double Slip = 0.03,
    double PriorSd = 2.0,
    double StopSd = 0.55,
    double SeenSetWeight = 0.6,
    double RepeatAnswerWeight = 0.5,
    double FinalSd = 0.8)
{
    public static PlacementEstimatorSettings Default { get; } = new();

    /// <summary>The level a learner is assumed to have before answering: halfway into the starting level's band.</summary>
    public double PriorMeanFor(string startingLevel) => AdaptivePlacementPolicy.Rank(startingLevel) + 0.5;

    public bool IsValid =>
        Guess is >= 0 and <= 0.5 && Slope is > 0 and <= 8 && Offset is >= -1 and <= 2 && Slip is >= 0 and < 0.3 &&
        PriorSd is >= 0.5 and <= 4 && StopSd is > 0.1 and <= 2 && SeenSetWeight is > 0 and <= 1 &&
        RepeatAnswerWeight is > 0 and <= 1 && FinalSd >= StopSd;
}

/// <summary>
/// What is known about one learner's level in one skill, as a probability over levels. It starts as a bell curve around the starting level
/// and is reshaped by every answer. Levels are numbers: PreA1 = 0 ... C2 = 6, with room for in-between values. A pure object with no
/// database and no clock: the same answers always give the same estimate.
/// </summary>
public sealed class SkillPosterior
{
    // From half a level below PreA1 to half a level above C2, so the two end levels own a full-width band like every other level.
    private const double GridMin = -0.5, GridStep = 0.25;
    internal const int Points = 29;
    private const double Floor = 1e-12;

    private readonly PlacementEstimatorSettings _settings;
    private readonly double[] _weight = new double[Points];

    public SkillPosterior(PlacementEstimatorSettings settings, double priorMean)
    {
        _settings = settings;
        double total = 0;
        for (var i = 0; i < Points; i++)
        {
            var z = (Theta(i) - priorMean) / settings.PriorSd;
            _weight[i] = Math.Exp(-0.5 * z * z);
            total += _weight[i];
        }
        for (var i = 0; i < Points; i++) _weight[i] /= total;
    }

    internal static double Theta(int index) => GridMin + index * GridStep;

    private static double Sigmoid(double x) => 1.0 / (1.0 + Math.Exp(-x));

    /// <summary>Chance that a learner at <paramref name="theta"/> answers a question of <paramref name="level"/> right.</summary>
    public double AnswerProbability(double theta, int level)
    {
        var s = _settings;
        return (s.Guess + (1 - s.Guess) * Sigmoid(s.Slope * (theta - level + s.Offset))) * (1 - s.Slip);
    }

    /// <summary>Folds one answer in. <paramref name="weight"/> below 1 lets an answer count for less (a question seen before).</summary>
    public void Update(int level, bool correct, double weight = 1.0)
    {
        double total = 0;
        for (var i = 0; i < Points; i++)
        {
            var p = AnswerProbability(Theta(i), level);
            var likelihood = Math.Max(correct ? p : 1 - p, Floor);
            _weight[i] *= weight >= 1.0 ? likelihood : Math.Pow(likelihood, weight);
            total += _weight[i];
        }
        for (var i = 0; i < Points; i++) _weight[i] /= total;
    }

    public double Mean
    {
        get
        {
            double mean = 0;
            for (var i = 0; i < Points; i++) mean += Theta(i) * _weight[i];
            return mean;
        }
    }

    public double Sd
    {
        get
        {
            var mean = Mean;
            double variance = 0;
            for (var i = 0; i < Points; i++) variance += _weight[i] * (Theta(i) - mean) * (Theta(i) - mean);
            return Math.Sqrt(variance);
        }
    }

    /// <summary>The level this skill is reported at: the mean, rounded to the nearest level (a half rounds up), kept within PreA1 to C2.</summary>
    public int Level => Math.Clamp((int)Math.Floor(Mean + 0.5), 0, AdaptivePlacementPolicy.Levels.Length - 1);

    /// <summary>
    /// How much one answer to a question of <paramref name="level"/> is expected to teach about this learner. The most informative
    /// question is a little above the current estimate (the learner is right about six times in ten there).
    /// </summary>
    public double ExpectedInformation(int level)
    {
        var s = _settings;
        double info = 0;
        for (var i = 0; i < Points; i++)
        {
            var p = AnswerProbability(Theta(i), level);
            var sg = (p / (1 - s.Slip) - s.Guess) / (1 - s.Guess);
            var slope = (1 - s.Guess) * s.Slope * sg * (1 - sg) * (1 - s.Slip);
            info += _weight[i] * slope * slope / (p * (1 - p));
        }
        return info;
    }
}

/// <summary>What one skill ended with: the level it is reported at and how sure the estimate is.</summary>
public sealed record SkillEstimate(string Skill, int Level, double Mean, double Sd);

public static class PlacementEstimator
{
    /// <summary>
    /// Rebuilds what is known about each skill from the answers given so far. It is recomputed from the history on every call (at most 64
    /// answers), so there is no estimator state to store, synchronise or repair. An answer counts as right when it earned all its points.
    /// </summary>
    public static IReadOnlyDictionary<string, SkillPosterior> Build(
        IEnumerable<AdaptivePlacementPolicy.Observation> history, PlacementEstimatorSettings settings, double priorMean)
    {
        var posteriors = AdaptivePlacementPolicy.Skills.ToDictionary(skill => skill, _ => new SkillPosterior(settings, priorMean));
        foreach (var answer in history.OrderBy(a => a.Sequence))
        {
            var level = AdaptivePlacementPolicy.Rank(answer.Level);
            if (level < 0 || answer.Maximum <= 0 || !posteriors.TryGetValue(answer.Skill, out var posterior)) continue;
            posterior.Update(level, answer.Earned >= answer.Maximum, answer.Repeated ? settings.RepeatAnswerWeight : 1.0);
        }
        return posteriors;
    }

    public static IReadOnlyList<SkillEstimate> Summarize(IReadOnlyDictionary<string, SkillPosterior> posteriors) =>
        AdaptivePlacementPolicy.Skills.Select(skill => new SkillEstimate(skill, posteriors[skill].Level, posteriors[skill].Mean, posteriors[skill].Sd)).ToArray();

    /// <summary>The overall level: the mean of the skills' levels, rounded to the nearest level (a half rounds up).</summary>
    public static int OverallLevel(IReadOnlyCollection<int> skillLevels) =>
        skillLevels.Count == 0 ? 0 : Math.Clamp((int)Math.Floor(skillLevels.Average() + 0.5), 0, AdaptivePlacementPolicy.Levels.Length - 1);

    /// <summary>How far apart the skills are, in levels. From 2 on, the overall level is only an average and the result says so.</summary>
    public static int Spread(IReadOnlyCollection<int> skillLevels) => skillLevels.Count == 0 ? 0 : skillLevels.Max() - skillLevels.Min();
}
