using System.Text.Json;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;

namespace Helix.Application.Features.LearningCompanion.DailyPlan;

/// <summary>Every number behind "today's plan". A starting point nobody has calibrated against real students yet.</summary>
public sealed record DailyPlanPolicy
{
    public static DailyPlanPolicy Default { get; } = new();

    /// <summary>The goals a student can choose, in minutes a day.</summary>
    public static readonly IReadOnlyList<int> Goals = [5, 10, 15];

    public int DefaultGoalMinutes { get; init; } = 10;

    /// <summary>One step is a short set: about this many minutes, so a goal of 15 is three steps.</summary>
    public int StepMinutes { get; init; } = 5;

    public int StepCount(int goalMinutes) => Math.Max(1, goalMinutes / StepMinutes);
}

/// <param name="Kind">Practice or Warmup, as the planner named it.</param>
/// <param name="Reason">The recommendation reason code the screens translate.</param>
public sealed record DailyPlanStep(string Kind, string Skill, string? DetailTag, string Reason);

public sealed record DailyPlanStepDto(string Kind, string Skill, string? DetailTag, string Reason, int Minutes, bool Done);

/// <param name="Ready">False while the server cannot keep a plan (no tables yet, or no self-study sessions): the screen shows none.</param>
/// <param name="PlanDate">The Vietnam calendar day.</param>
/// <param name="NextStepIndex">The first step not done yet, or null when every step is done (or there are none).</param>
public sealed record DailyPlanDto(
    bool Ready,
    DateOnly PlanDate,
    int GoalMinutes,
    IReadOnlyList<DailyPlanStepDto> Steps,
    int DoneCount,
    bool Completed,
    int? NextStepIndex)
{
    public static DailyPlanDto NotReady(DateOnly day, int goal) => new(false, day, goal, [], 0, false, null);
}

/// <summary>A finished set of the day: the skill, and how many of its questions were answered.</summary>
public sealed record FinishedSet(string Skill, int Answered, int QuestionCount);

/// <summary>Pure rules of the daily plan: which steps, and which of them are done. Nothing is read or written here.</summary>
public static class DailyPlanner
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>
    /// The steps for a goal. The planner's practice suggestions come first, in its order; when the goal needs more, the other
    /// skills that can be studied follow (skills at their practice ceiling last), and only then does a skill come back again.
    /// Placement is not a step: it is not a self-study set and the Hub offers it on its own before the plan. When the planner
    /// suggests no practice at all, the skills that can be studied fill the plan.
    /// </summary>
    public static List<DailyPlanStep> Build(
        IReadOnlyList<Recommendation> suggestions,
        IReadOnlyCollection<string> studiableSkills,
        IReadOnlyCollection<string> ceilingReadySkills,
        int goalMinutes,
        DailyPlanPolicy? policy = null)
    {
        var rules = policy ?? DailyPlanPolicy.Default;
        var wanted = rules.StepCount(goalMinutes);
        var steps = new List<DailyPlanStep>();

        foreach (var item in suggestions)
        {
            if (item.Kind == RecommendationKind.Placement || item.Skill is null) continue;
            if (!studiableSkills.Contains(item.Skill) || steps.Any(s => s.Skill == item.Skill)) continue;
            steps.Add(new DailyPlanStep(item.Kind.ToString(), item.Skill, item.DetailTag, item.Reason.ToString()));
        }
        var rest = CompanionSkills.All
            .Where(skill => studiableSkills.Contains(skill) && steps.All(s => s.Skill != skill))
            .OrderBy(skill => ceilingReadySkills.Contains(skill))
            .ToList();
        foreach (var skill in rest)
        {
            if (steps.Count >= wanted) break;
            steps.Add(new DailyPlanStep(nameof(RecommendationKind.Practice), skill, null, nameof(RecommendationReason.KeepSharp)));
        }

        // Fewer skills than steps: the same skill again, in the order already chosen. Nothing can be studied: no steps.
        for (var i = 0; steps.Count > 0 && steps.Count < wanted; i++)
        {
            var again = steps[i % steps.Count];
            steps.Add(again with { DetailTag = null, Reason = nameof(RecommendationReason.KeepSharp) });
        }
        return steps.Take(wanted).ToList();
    }

    /// <summary>
    /// The goal changed in the middle of the day: keep the steps already there, so what was done still counts, and add or drop at the
    /// end. <paramref name="fresh"/> supplies the added ones.
    /// </summary>
    public static List<DailyPlanStep> Resize(IReadOnlyList<DailyPlanStep> current, IReadOnlyList<DailyPlanStep> fresh,
        int goalMinutes, DailyPlanPolicy? policy = null)
    {
        var wanted = (policy ?? DailyPlanPolicy.Default).StepCount(goalMinutes);
        if (current.Count >= wanted) return current.Take(wanted).ToList();
        var steps = current.ToList();
        foreach (var step in fresh)
        {
            if (steps.Count >= wanted) break;
            if (steps.All(s => s.Skill != step.Skill)) steps.Add(step);
        }
        for (var i = 0; steps.Count > 0 && steps.Count < wanted; i++)
            steps.Add(steps[i % steps.Count] with { DetailTag = null, Reason = nameof(RecommendationReason.KeepSharp) });
        return steps;
    }

    /// <summary>
    /// A step is done when a finished set of its skill answered enough questions: all of them, or at least
    /// <see cref="SelfStudyPolicy.MinScoredAnswers"/> when the set was ended early. Each finished set pays one step, in order, so a
    /// skill that is in the plan twice needs two sets.
    /// </summary>
    public static bool[] Done(IReadOnlyList<DailyPlanStep> steps, IReadOnlyList<FinishedSet> finished, SelfStudyPolicy? policy = null)
    {
        var minimum = (policy ?? SelfStudyPolicy.Default).MinScoredAnswers;
        var unused = finished
            .Where(set => set.Answered >= Math.Min(minimum, set.QuestionCount))
            .Select(set => set.Skill)
            .ToList();
        var done = new bool[steps.Count];
        for (var i = 0; i < steps.Count; i++)
        {
            var at = unused.IndexOf(steps[i].Skill);
            if (at < 0) continue;
            unused.RemoveAt(at);
            done[i] = true;
        }
        return done;
    }

    public static string Serialize(IReadOnlyList<DailyPlanStep> steps) => JsonSerializer.Serialize(steps, Json);

    /// <summary>The stored steps; a value that cannot be read is treated as no steps rather than failing the screen.</summary>
    public static List<DailyPlanStep> Parse(string json)
    {
        try { return JsonSerializer.Deserialize<List<DailyPlanStep>>(json, Json) ?? []; }
        catch (JsonException) { return []; }
    }

    public static DailyPlanDto ToDto(DateOnly day, int goalMinutes, IReadOnlyList<DailyPlanStep> steps, IReadOnlyList<FinishedSet> finished,
        DailyPlanPolicy? policy = null)
    {
        var rules = policy ?? DailyPlanPolicy.Default;
        var done = Done(steps, finished);
        var dtoSteps = steps.Select((s, i) => new DailyPlanStepDto(s.Kind, s.Skill, s.DetailTag, s.Reason, rules.StepMinutes, done[i])).ToList();
        var doneCount = done.Count(d => d);
        int? next = Array.IndexOf(done, false) is var index and >= 0 ? index : null;
        return new DailyPlanDto(true, day, goalMinutes, dtoSteps, doneCount, steps.Count > 0 && doneCount == steps.Count, next);
    }
}
