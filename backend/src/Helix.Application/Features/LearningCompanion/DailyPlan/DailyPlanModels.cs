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

    public int DefaultGoalMinutes { get; init; } = 15;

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
    /// The steps for a goal. A full 15-minute daily journey spans the three core practice pillars:
    /// 1) the top self-study skill chosen by the planner (or the first studiable skill with ceiling skills last),
    /// 2) AI Speaking practice, and
    /// 3) Listening video practice.
    /// Shorter goals trim from the end (5 min = Self-Study; 10 min = Self-Study + Speaking; 15 min = all 3).
    /// Placement is never a step: it is offered on its own before the plan. Nothing studiable produces no steps.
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

        // 1. Primary written self-study pillar: start with the planner's top non-Placement suggestion for a studiable skill.
        var primary = suggestions.FirstOrDefault(item =>
            item.Kind != RecommendationKind.Placement && item.Skill is not null && studiableSkills.Contains(item.Skill));
        if (primary is not null)
        {
            steps.Add(new DailyPlanStep(primary.Kind.ToString(), primary.Skill!, primary.DetailTag, primary.Reason.ToString()));
        }
        else
        {
            var fallbackSkill = CompanionSkills.All
                .Where(studiableSkills.Contains)
                .OrderBy(ceilingReadySkills.Contains)
                .FirstOrDefault();
            if (fallbackSkill is not null)
                steps.Add(new DailyPlanStep(nameof(RecommendationKind.Practice), fallbackSkill, null, nameof(RecommendationReason.KeepSharp)));
        }

        if (steps.Count == 0) return steps;

        // 2 & 3. Core communicative pillars: Speaking, then Listening.
        if (steps.Count < wanted)
            steps.Add(new DailyPlanStep(nameof(RecommendationKind.Practice), CompanionSkills.Speaking, null, nameof(RecommendationReason.KeepSharp)));
        if (steps.Count < wanted)
            steps.Add(new DailyPlanStep(nameof(RecommendationKind.Practice), CompanionSkills.Listening, null, nameof(RecommendationReason.KeepSharp)));

        // If a custom policy asks for more than three steps, add remaining studiable skills (ceiling skills last), then repeat.
        var extraSuggestions = suggestions
            .Where(item => item.Kind != RecommendationKind.Placement && item.Skill is not null && studiableSkills.Contains(item.Skill))
            .Where(item => steps.All(s => s.Skill != item.Skill));
        foreach (var item in extraSuggestions)
        {
            if (steps.Count >= wanted) break;
            steps.Add(new DailyPlanStep(item.Kind.ToString(), item.Skill!, item.DetailTag, item.Reason.ToString()));
        }

        var rest = CompanionSkills.All
            .Where(skill => studiableSkills.Contains(skill) && steps.All(s => s.Skill != skill))
            .OrderBy(ceilingReadySkills.Contains)
            .ToList();
        foreach (var skill in rest)
        {
            if (steps.Count >= wanted) break;
            steps.Add(new DailyPlanStep(nameof(RecommendationKind.Practice), skill, null, nameof(RecommendationReason.KeepSharp)));
        }

        for (var i = 0; steps.Count < wanted; i++)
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
        // Prefer missing communicative pillars (Speaking, Listening) from fresh before adding a second written skill.
        var prioritizedFresh = fresh
            .OrderBy(s => s.Skill is CompanionSkills.Speaking or CompanionSkills.Listening ? 0 : 1);
        foreach (var step in prioritizedFresh)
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
            .Where(set => set.QuestionCount > 0 && set.Answered >= Math.Min(minimum, set.QuestionCount))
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

    /// <summary>The skills a step of this version can run: a self-study set, AI speaking or a listening video.</summary>
    public static readonly IReadOnlyList<string> StepSkills =
        [.. SelfStudyPolicy.Skills, CompanionSkills.Speaking, CompanionSkills.Listening];

    /// <summary>
    /// The stored steps; a value that cannot be read is treated as no steps rather than failing the screen. Every version of the app
    /// shares one database, so today's plan may have been saved by a version with other kinds of step: a step this version cannot run
    /// is left out rather than sent to a screen that does not know it.
    /// </summary>
    public static List<DailyPlanStep> Parse(string json)
    {
        try
        {
            var steps = JsonSerializer.Deserialize<List<DailyPlanStep>>(json, Json) ?? [];
            return steps.Where(step => StepSkills.Contains(step.Skill, StringComparer.Ordinal)).ToList();
        }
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
