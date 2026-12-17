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

/// <param name="Kind">Practice, Warmup or Review, as the planner named it.</param>
/// <param name="DetailTag">A knowledge point to put first; for a review, the topic's code.</param>
/// <param name="Reason">The recommendation reason code the screens translate.</param>
/// <param name="Target">For a review: where it opens (<see cref="ReviewTargets"/>). An older version ignores it.</param>
public sealed record DailyPlanStep(string Kind, string Skill, string? DetailTag, string Reason, string? Target = null);

/// <param name="Target">For a review: where it opens (<see cref="ReviewTargets"/>).</param>
/// <param name="TopicNameEn">The topic's name, in English and in Vietnamese: for a review its topic, for a practice step the topic its weak
/// point (a question label) belongs to. Null when the step names no topic, or a label no topic covers.</param>
public sealed record DailyPlanStepDto(string Kind, string Skill, string? DetailTag, string Reason, int Minutes, bool Done,
    string? Target = null, string? TopicNameEn = null, string? TopicNameVi = null);

/// <param name="Ready">False while the server cannot keep a plan (no tables yet, or no self-study sessions): the screen shows none.</param>
/// <param name="PlanDate">The Vietnam calendar day.</param>
/// <param name="NextStepIndex">The first step not done yet, or null when every step is done (or there are none).</param>
/// <param name="PracticedToday">The skills the student really finished something in today (a completed speaking call, a listening
/// quiz or dictation, a self-study set that answered enough to count for the plan), in the companion's order, whether or not the plan has a step for them:
/// the overview marks its speaking and listening stops from it. Null when the plan is not ready.</param>
public sealed record DailyPlanDto(
    bool Ready,
    DateOnly PlanDate,
    int GoalMinutes,
    IReadOnlyList<DailyPlanStepDto> Steps,
    int DoneCount,
    bool Completed,
    int? NextStepIndex,
    IReadOnlyList<string>? PracticedToday = null)
{
    public static DailyPlanDto NotReady(DateOnly day, int goal) => new(false, day, goal, [], 0, false, null);
}

/// <summary>A finished set of the day: the skill, and how many of its questions were answered.</summary>
/// <param name="IsReview">A topic a mistake review asked about (its topic row in the ledger): it pays only the review step of that topic.</param>
/// <param name="Topic">For a mistake review: the topic.</param>
public sealed record FinishedSet(string Skill, int Answered, int QuestionCount, bool IsReview = false, string? Topic = null);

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
    /// A review the planner puts first is the written step (D4); one that opens the mistake review needs no self-study questions, so it
    /// leads even when the bank cannot serve its skill.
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
        var primary = suggestions.FirstOrDefault(item => Runs(item, studiableSkills));
        if (primary is not null)
        {
            steps.Add(Step(primary));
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
            .Where(item => Runs(item, studiableSkills))
            .Where(item => steps.All(s => s.Skill != item.Skill));
        foreach (var item in extraSuggestions)
        {
            if (steps.Count >= wanted) break;
            steps.Add(Step(item));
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
            steps.Add(Again(steps[i % steps.Count]));
        return steps.Take(wanted).ToList();
    }

    /// <summary>A suggestion a step can run: a self-study set of a skill the bank serves, or a mistake review.</summary>
    private static bool Runs(Recommendation item, IReadOnlyCollection<string> studiableSkills) =>
        item.Kind != RecommendationKind.Placement && item.Skill is not null &&
        (studiableSkills.Contains(item.Skill) ||
         item.Topic?.Opens == ReviewTargets.MistakeReview && StepSkills.Contains(item.Skill, StringComparer.Ordinal));

    private static DailyPlanStep Step(Recommendation item) =>
        new(item.Kind.ToString(), item.Skill!, item.DetailTag, item.Reason.ToString(), item.Topic?.Opens);

    /// <summary>A step repeated to fill the goal: a plain practice set of its skill.</summary>
    private static DailyPlanStep Again(DailyPlanStep step) => step with
    {
        Kind = step.Kind == nameof(RecommendationKind.Review) ? nameof(RecommendationKind.Practice) : step.Kind,
        DetailTag = null, Reason = nameof(RecommendationReason.KeepSharp), Target = null,
    };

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
            steps.Add(Again(steps[i % steps.Count]));
        return steps;
    }

    /// <summary>
    /// A step is done when a finished set of its skill answered enough questions: all of them, or at least
    /// <see cref="SelfStudyPolicy.MinScoredAnswers"/> when the set was ended early. Each finished set pays one step, in order, so a
    /// skill that is in the plan twice needs two sets. A review step that opens the mistake review is paid only by a mistake review that
    /// asked about its topic (the review's topic row), not by one about other topics; a review step that opens self-study is paid by a
    /// set of its skill. A mistake review pays no other step.
    /// Then a practice or warm-up step still open is paid by a set of another self-study skill that no step needed: the Hub lets the student swap
    /// the written step for another skill, and a student may open self-study on their own. A review step is about its topic and is never
    /// paid that way, and a speaking call or a listening quiz or dictation never pays a written step.
    /// </summary>
    public static bool[] Done(IReadOnlyList<DailyPlanStep> steps, IReadOnlyList<FinishedSet> finished, SelfStudyPolicy? policy = null)
    {
        var unused = finished.Where(set => Counts(set, policy)).ToList();
        var done = new bool[steps.Count];
        for (var i = 0; i < steps.Count; i++)
        {
            var step = steps[i];
            var at = step.Kind == nameof(RecommendationKind.Review) && step.Target == ReviewTargets.MistakeReview
                ? unused.FindIndex(set => set.IsReview && set.Topic == step.DetailTag)
                : unused.FindIndex(set => !set.IsReview && set.Skill == step.Skill);
            if (at < 0) continue;
            unused.RemoveAt(at);
            done[i] = true;
        }
        for (var i = 0; i < steps.Count; i++)
        {
            if (done[i] || steps[i].Kind == nameof(RecommendationKind.Review) || !SelfStudyPolicy.Skills.Contains(steps[i].Skill)) continue;
            var at = unused.FindIndex(set => !set.IsReview && SelfStudyPolicy.Skills.Contains(set.Skill));
            if (at < 0) break;
            unused.RemoveAt(at);
            done[i] = true;
        }
        return done;
    }

    /// <summary>A finished set answered enough to count: all its questions, or the minimum when it was ended early.</summary>
    private static bool Counts(FinishedSet set, SelfStudyPolicy? policy) =>
        set.QuestionCount > 0 && set.Answered >= Math.Min((policy ?? SelfStudyPolicy.Default).MinScoredAnswers, set.QuestionCount);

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
        var dtoSteps = steps.Select((s, i) =>
        {
            var topic = s.Kind == nameof(RecommendationKind.Review)
                ? LearningTopics.Find(s.DetailTag)
                // A practice step's weak point is a question label ("articles"): the screens show the topic it belongs to, as the Hub's
                // topic lists name it, never the label itself. The label stays the step's DetailTag, which starts the set.
                : LearningTopics.Of(s.Skill, s.DetailTag) is { } code && LearningTopics.IsSpecific(code) ? LearningTopics.Find(code) : null;
            return new DailyPlanStepDto(s.Kind, s.Skill, s.DetailTag, s.Reason, rules.StepMinutes, done[i], s.Target, topic?.NameEn, topic?.NameVi);
        }).ToList();
        var doneCount = done.Count(d => d);
        int? next = Array.IndexOf(done, false) is var index and >= 0 ? index : null;
        var practiced = CompanionSkills.All.Where(skill => finished.Any(f => !f.IsReview && f.Skill == skill && Counts(f, null))).ToArray();
        return new DailyPlanDto(true, day, goalMinutes, dtoSteps, doneCount, steps.Count > 0 && doneCount == steps.Count, next, practiced);
    }
}
