using Helix.Application.Features.AdaptivePlacement;

namespace Helix.Application.Features.LearningCompanion.Recommendations;

/// <summary>
/// Decides what a student should do today, by fixed rules in a fixed order. A pure function: the same input always gives the same
/// answer, nothing is random, no AI is involved, and nothing is read or written here.
/// </summary>
public static class RecommendationPlanner
{
    /// <summary>The skills a placement test measures.</summary>
    private static readonly string[] PlacementSkills = [CompanionSkills.Grammar, CompanionSkills.Vocabulary, CompanionSkills.Reading];

    public static IReadOnlyList<Recommendation> Plan(RecommendationInput input, RecommendationPolicy? policy = null)
    {
        var rules = policy ?? RecommendationPolicy.Default;
        var items = new List<Recommendation>();

        // The same kind of recommendation for the same skill is never listed twice, and Placement appears at most once.
        void Add(Recommendation recommendation)
        {
            if (recommendation.Kind == RecommendationKind.Placement && items.Any(i => i.Kind == RecommendationKind.Placement)) return;
            if (!items.Any(i => i.Kind == recommendation.Kind && i.Skill == recommendation.Skill)) items.Add(recommendation);
        }

        // Skills in the order of the companion, so a tie is always settled the same way whatever order the caller listed them in.
        var studiable = CompanionSkills.All.Where(s => input.StudiableSkills.Contains(s)).Select(s => input.State.Of(s)).ToList();
        var ceilingReady = input.CeilingReadySkills.ToHashSet(StringComparer.Ordinal);
        // When a skill has already mastered its +LevelReach ceiling, prefer skills with room to grow (especially during retake cooldown).
        var uncappedStudiable = studiable.Where(s => !ceilingReady.Contains(s.Skill)).ToList();
        var practicePool = uncappedStudiable.Count > 0 ? uncappedStudiable : studiable;

        // 1 and 2. Placement comes first when it is open, or when there is no level to go on at all.
        if (input.PlacementInProgress)
            Add(Placement(RecommendationReason.PlacementInProgress, rules));
        else if (!input.HasPlacementResult && !input.PlacementCoolingDown)
            Add(Placement(RecommendationReason.PlacementNeeded, rules));

        // 2b. When a skill has mastered the +LevelReach ceiling below C2 and no cooldown is running, retaking placement unlocks higher levels.
        var ceilingSkill = CompanionSkills.All.FirstOrDefault(s => ceilingReady.Contains(s));
        if (ceilingSkill is not null && input.HasPlacementResult && !input.PlacementInProgress && !input.PlacementCoolingDown)
            Add(new Recommendation(RecommendationKind.Placement, RecommendationReason.PracticeCeilingReached, null, ceilingSkill,
                rules.PlacementMinutes));

        // 2c. A topic that keeps going wrong (plan 3.7): the one that asks for practice most, among those that need review.
        if (Review(input, rules) is { } review)
            Add(review);

        // 3. The weakest skill, among those known well enough to rank, unless it is already solid.
        //    When skills have measured CEFR levels, never call a higher-level skill "weakest" ahead of a strictly lower-level skill.
        var lowestMeasuredRank = practicePool
            .Where(s => s.Measured is not null)
            .Select(s => (int?)AdaptivePlacementPolicy.Rank(s.Measured!.Band))
            .Min();
        var weakestPool = lowestMeasuredRank is { } minRank
            ? practicePool.Where(s => s.Measured is not null && AdaptivePlacementPolicy.Rank(s.Measured.Band) == minRank).ToList()
            : practicePool;
        var weakest = weakestPool
            .Where(s => s.Score is not null && s.Confidence >= rules.RankingConfidence)
            .OrderBy(s => s.Score)
            .FirstOrDefault();
        var weakestRecommended = weakest is not null && weakest.Status != MasteryStatus.Solid;
        if (weakestRecommended)
            Add(Practice(RecommendationReason.WeakestSkill, weakest!.Skill, WeakTag(input, weakest.Skill, rules), rules));

        // 4. A student with a level but too little evidence to rank (one placement is at most a third of full confidence) still gets a
        //    place to start: the skill whose measured level is lowest.
        if (!weakestRecommended)
        {
            var lowest = practicePool
                .Where(s => s.Measured is not null)
                .OrderBy(s => AdaptivePlacementPolicy.Rank(s.Measured!.Band))
                .ThenBy(s => s.Score ?? 1m)
                .FirstOrDefault();
            if (lowest is not null)
                Add(Practice(RecommendationReason.LowestLevel, lowest.Skill, WeakTag(input, lowest.Skill, rules), rules));
        }

        // 5. A skill the student chose as a goal and has left alone, the longest idle first.
        foreach (var idle in practicePool
                     .Where(s => input.TargetSkills.Contains(s.Skill))
                     .Select(s => (Mastery: s, Days: IdleDays(s, input.Now)))
                     .Where(x => x.Days >= rules.SkillIdleDays)
                     .OrderByDescending(x => x.Days))
            Add(Practice(RecommendationReason.SkillIdle, idle.Mastery.Skill, WeakTag(input, idle.Mastery.Skill, rules), rules));

        // 6. Measure again when the test could not set a level for one of its skills, or the newest level is old. Not while the wait
        //    after the last result runs, and not when a test is already open.
        if (input.HasPlacementResult && !input.PlacementInProgress && !input.PlacementCoolingDown)
        {
            var placementStates = PlacementSkills.Select(input.State.Of).ToList();
            if (placementStates.Any(s => s.Measured is null))
                Add(Placement(RecommendationReason.PlacementRecheck, rules));
            else if (placementStates.Max(s => s.Measured!.At) < input.Now.AddDays(-rules.PlacementStaleDays))
                Add(Placement(RecommendationReason.PlacementStale, rules));
        }

        // 7. A student with no history at all starts easy, next to the placement above. Otherwise this only fills an empty list, so that
        //    there is always something to do when something can be studied.
        var noHistory = input.State.Skills.All(s => s.EvidenceCount == 0);
        if (noHistory && studiable.Count > 0)
        {
            var first = studiable.FirstOrDefault(s => s.Skill == CompanionSkills.Grammar) ?? studiable[0];
            Add(new Recommendation(RecommendationKind.Warmup, RecommendationReason.FirstSteps, first.Skill, null, rules.WarmupMinutes));
        }
        else if (items.Count == 0 && studiable.Count > 0)
        {
            var oldest = studiable.OrderByDescending(s => IdleDays(s, input.Now)).First();
            Add(Practice(RecommendationReason.KeepSharp, oldest.Skill, WeakTag(input, oldest.Skill, rules), rules));
        }

        return items.Take(rules.MaxItems).ToList();
    }

    /// <summary>The review of the topic with the highest priority among those that need review (<see cref="ReviewTopics"/>).</summary>
    private static Recommendation? Review(RecommendationInput input, RecommendationPolicy rules)
    {
        foreach (var (skill, topic) in ReviewTopics(input))
            return new Recommendation(RecommendationKind.Review, RecommendationReason.RecurringMistake, skill, topic.Code,
                rules.ReviewMinutes) { Topic = topic };
        return null;
    }

    /// <summary>
    /// The topics that need review and can be reviewed, highest priority first: the first is the planner's review, and the learning
    /// snapshot lists the first few. An "other" topic names no point to practise and a sound belongs to the spoken Fix it drill, so
    /// neither is listed. A topic with open speaking mistakes opens the mistake review; one weak only in questions opens a self-study
    /// set of its skill, so only when self-study can serve that skill.
    /// </summary>
    public static IEnumerable<(string Skill, RecommendationTopic Topic)> ReviewTopics(RecommendationInput input)
    {
        foreach (var weak in input.WeakTopics
                     .Where(t => t.NeedsReview)
                     .OrderByDescending(t => t.Priority)
                     .ThenBy(t => t.Topic.Code, StringComparer.Ordinal))
        {
            var topic = weak.Topic;
            if (!LearningTopics.IsSpecific(topic.Code) || topic.Skill == CompanionSkills.Pronunciation) continue;
            var opens = weak.Speaking.Times > 0 ? ReviewTargets.MistakeReview
                : input.StudiableSkills.Contains(topic.Skill) ? ReviewTargets.SelfStudy
                : null;
            if (opens is null) continue;

            DateTimeOffset?[] dates = [weak.Speaking.LastAt, weak.SelfStudy.LastAt, weak.Placement.LastAt, weak.Workout.LastAt,
                weak.ClassExercise.LastAt];
            yield return (topic.Skill, new RecommendationTopic(topic.Code, topic.NameEn, topic.NameVi, weak.Speaking.RecentTimes,
                weak.Answered, weak.Answered - weak.Correct, dates.Max(), opens));
        }
    }

    private static Recommendation Placement(RecommendationReason reason, RecommendationPolicy rules) =>
        new(RecommendationKind.Placement, reason, null, null, rules.PlacementMinutes);

    private static Recommendation Practice(RecommendationReason reason, string skill, string? tag, RecommendationPolicy rules) =>
        new(RecommendationKind.Practice, reason, skill, tag, rules.PracticeMinutes);

    /// <summary>Whole days since the student last did anything in the skill. A skill never touched counts as idle forever.</summary>
    private static int IdleDays(SkillMastery skill, DateTimeOffset now) =>
        skill.LastEvidenceAt is { } last ? Math.Max(0, (int)Math.Floor((now - last).TotalDays)) : int.MaxValue;

    /// <summary>The weakest point of the skill the evidence names, or null. A tie goes to the tag that sorts first.</summary>
    private static string? WeakTag(RecommendationInput input, string skill, RecommendationPolicy rules) =>
        input.WeakDetails
            .Where(d => d.Skill == skill && d.Answers >= rules.MinDetailAnswers && d.Ratio < rules.WeakDetailRatio)
            .OrderBy(d => d.Ratio)
            .ThenBy(d => d.Tag, StringComparer.Ordinal)
            .Select(d => d.Tag)
            .FirstOrDefault();
}
