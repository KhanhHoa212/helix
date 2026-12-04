namespace Helix.Domain.Entities;

/// <summary>
/// What a student set out to practise on one Vietnam calendar day: a few steps (skills) fixed when the day's plan was first read,
/// so the plan does not change under the student while the evidence does. Whether a step is done is never stored: it is worked
/// out from the day's finished self-study sessions. The newest plan also carries the student's daily goal into the next day.
/// </summary>
public class DailyStudyPlan
{
    public long Id { get; set; }
    public long StudentId { get; set; }

    /// <summary>The Vietnam calendar day (UTC+7) the plan is for.</summary>
    public DateOnly PlanDate { get; set; }

    /// <summary>The minutes a day the student chose: 5, 10 or 15. Each step is about five minutes.</summary>
    public int GoalMinutes { get; set; }

    /// <summary>JSON array of the steps, in order: skill, detail tag, reason code and kind. Meaning lives in the application.</summary>
    public string StepsJson { get; set; } = "[]";

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}
