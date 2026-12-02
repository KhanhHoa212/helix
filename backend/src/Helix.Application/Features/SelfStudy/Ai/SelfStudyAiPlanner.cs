namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>Why the AI was or was not asked to write. Only <see cref="Queue"/> starts a job.</summary>
public enum SelfStudyAiDecision
{
    Queue,
    Disabled,
    /// <summary>Reading, or a level the writer has no guide for.</summary>
    NotWritten,
    /// <summary>The student still has enough unseen questions, and enough unseen AI questions, at the level.</summary>
    Enough,
    /// <summary>The skill and level already hold the most unreviewed drafts allowed.</summary>
    CellFull,
    /// <summary>The student has caused the most jobs allowed today.</summary>
    StudentLimit,
    /// <summary>A job for this skill and level is already running.</summary>
    Busy,
    /// <summary>The provider failed a moment ago.</summary>
    CoolingDown,
}

/// <param name="UnseenAtLevel">Question families at the level the student has never been given (approved and servable drafts).</param>
/// <param name="UnseenDraftsAtLevel">Of those, the servable AI drafts.</param>
/// <param name="DraftsInCell">Unreviewed AI drafts of the skill and level, served or not.</param>
/// <param name="StudentJobsToday">Jobs the student caused today that the provider did not fail.</param>
/// <param name="CellBusy">A job for the skill and level is queued or running and its lease has not run out.</param>
/// <param name="LastProviderFailureAt">When a job last failed because of the provider (any skill, any student).</param>
public sealed record SelfStudyAiCellState(
    int UnseenAtLevel,
    int DraftsInCell,
    int StudentJobsToday,
    bool CellBusy,
    DateTimeOffset? LastProviderFailureAt,
    int UnseenDraftsAtLevel = int.MaxValue);

/// <summary>Whether to ask the AI for more questions now. Pure.</summary>
public static class SelfStudyAiPlanner
{
    public static SelfStudyAiDecision Decide(SelfStudyAiPolicy policy, string skill, string level, SelfStudyAiCellState state,
        DateTimeOffset now)
    {
        if (!policy.Enabled) return SelfStudyAiDecision.Disabled;
        if (!policy.Writes(skill, level)) return SelfStudyAiDecision.NotWritten;
        if (Enough(policy, state.UnseenAtLevel, state.UnseenDraftsAtLevel)) return SelfStudyAiDecision.Enough;
        if (state.DraftsInCell >= policy.MaxDraftsPerCell) return SelfStudyAiDecision.CellFull;
        if (state.StudentJobsToday >= policy.MaxJobsPerStudentPerDay) return SelfStudyAiDecision.StudentLimit;
        if (state.CellBusy) return SelfStudyAiDecision.Busy;
        if (state.LastProviderFailureAt is { } failed && now - failed < policy.ProviderCooldown) return SelfStudyAiDecision.CoolingDown;
        return SelfStudyAiDecision.Queue;
    }

    /// <summary>Enough unseen questions at the level for two sessions, and enough unseen AI questions for their AI share.</summary>
    public static bool Enough(SelfStudyAiPolicy policy, int unseenAtLevel, int unseenDraftsAtLevel) =>
        unseenAtLevel >= policy.UnseenThreshold && unseenDraftsAtLevel >= policy.DraftBuffer;

    /// <summary>A failed job counts against nobody's daily limit and starts the cool-down, unless it only ran out of time on a
    /// restart.</summary>
    public static bool IsProviderFailure(string status, string? errorCode) =>
        status == "Failed" && errorCode != SelfStudyAiNames.LeaseExpired;
}
