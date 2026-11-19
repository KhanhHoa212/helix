namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// What the bank can offer for one skill, per level (index 0 = PreA1 ... 6 = C2): the size, in questions, of the smallest eligible set the
/// student has never seen, and of the smallest one the student has seen already. 0 means there is none.
/// </summary>
public sealed record PlannerSkillPool(int[] FreshSize, int[] SeenSize);

/// <summary>The next group of questions to serve.</summary>
public sealed record PlannerServe(string Skill, int Level, bool Seen, int SetSize);

/// <summary>
/// Decides what the test does next, from the answers so far and what the bank offers (algorithm v3). Pure: the production code feeds it the
/// real bank, and the calibration tests feed it an unlimited one, so both run exactly the same logic.
/// </summary>
public static class PlacementPlanner
{
    /// <summary>The test may stop early: enough questions in total and per skill, and every skill estimated closely enough.</summary>
    public static bool ShouldStop(
        PlacementPolicyInput policy,
        PlacementEstimatorSettings settings,
        IReadOnlyList<AdaptivePlacementPolicy.Observation> history,
        IReadOnlyDictionary<string, SkillPosterior> posteriors) =>
        history.Count >= policy.MinimumItems && AdaptivePlacementPolicy.Skills.All(skill =>
            history.Count(a => a.Skill == skill) >= policy.MinimumItemsPerSkill && posteriors[skill].Sd <= settings.StopSd);

    /// <summary>
    /// The skill to ask about next is one that still stands in the way of stopping (too few questions, or not known closely enough), the least
    /// certain first, among those that still leave room for every other skill to reach its minimum; only when none does, the least certain
    /// of the rest. The group is the one, at any level, that teaches the most (a seen set at a discount). Returns null when nothing can be
    /// served. A skill that is already settled must not take the questions of one that is not: a learner far better in two skills than in the
    /// third would otherwise be asked about the two until the budget forced the third.
    /// </summary>
    /// <param name="minimumLoads">Per skill, the fewest further questions that skill still needs to reach its minimum, or null when the bank
    /// cannot supply them. Computed by the caller, because it needs the sizes of the sets the bank holds.</param>
    public static PlannerServe? ChooseNext(
        PlacementPolicyInput policy,
        PlacementEstimatorSettings settings,
        IReadOnlyList<AdaptivePlacementPolicy.Observation> history,
        IReadOnlyDictionary<string, SkillPosterior> posteriors,
        IReadOnlyDictionary<string, PlannerSkillPool> pools,
        IReadOnlyDictionary<string, int?> minimumLoads)
    {
        var remaining = policy.MaximumItems - history.Count;
        if (remaining <= 0) return null;
        var skills = AdaptivePlacementPolicy.Skills;

        bool Settled(string skill) =>
            history.Count(a => a.Skill == skill) >= policy.MinimumItemsPerSkill && posteriors[skill].Sd <= settings.StopSd;
        var order = skills
            .OrderBy(skill => Settled(skill) ? 1 : 0)
            .ThenByDescending(skill => Math.Round(posteriors[skill].Sd, 3))
            .ThenBy(skill => history.Count(a => a.Skill == skill))
            .ThenBy(skill => Array.IndexOf(skills, skill));

        foreach (var skill in order)
        {
            var others = skills.Where(other => other != skill).ToArray();
            if (others.Any(other => minimumLoads[other] is null)) continue;
            var budget = remaining - others.Sum(other => minimumLoads[other]!.Value);
            if (budget < 1) continue;

            var posterior = posteriors[skill];
            var pool = pools[skill];
            PlannerServe? best = null;
            double bestScore = -1, bestDistance = double.MaxValue;
            for (var level = 0; level < AdaptivePlacementPolicy.Levels.Length; level++)
            {
                bool seen;
                int size;
                if (pool.FreshSize[level] > 0) { seen = false; size = pool.FreshSize[level]; }
                else if (pool.SeenSize[level] > 0) { seen = true; size = pool.SeenSize[level]; }
                else continue;
                if (size > budget) continue;

                var score = posterior.ExpectedInformation(level) * (seen ? settings.SeenSetWeight : 1.0);
                var distance = Math.Abs(level - posterior.Mean);
                if (score > bestScore + 1e-12 || (Math.Abs(score - bestScore) <= 1e-12 && distance < bestDistance))
                {
                    best = new PlannerServe(skill, level, seen, size);
                    bestScore = score;
                    bestDistance = distance;
                }
            }
            if (best is not null) return best;
        }
        return null;
    }
}
