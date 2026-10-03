namespace Helix.Application.Features.Assessments;

/// <summary>
/// Poor-man's CAT routing: stage 1 is the routing stage;
/// scoring at/above the branch threshold routes to the hard branch (stage 3),
/// otherwise to the easy branch (stage 2).
///
/// There are two rounds of questions per attempt (TotalStages = 2):
///   Round 1 — served from bank questions tagged Stage = 1 (RoutingStage)
///   Round 2 — served from bank questions tagged Stage = 2 or 3 depending on score
///
/// Note: The bank uses three stage tags (1, 2, 3) to differentiate easy vs hard
/// branch question sets. The attempt itself only advances through two rounds.
/// IsLastStage(currentStage) compares the ROUND counter (1-based), not the tag.
/// </summary>
public static class AssessmentStaging
{
    /// <summary>Stage tag for routing questions (served in round 1).</summary>
    public const short RoutingStage = 1;

    /// <summary>Stage tag for easy-branch questions (served in round 2 for low scorers).</summary>
    public const short EasyBranchStage = 2;

    /// <summary>Stage tag for hard-branch questions (served in round 2 for high scorers).</summary>
    public const short HardBranchStage = 3;

    /// <summary>
    /// Total number of ROUNDS per attempt (not the number of distinct stage tags).
    /// Round 1 = routing, Round 2 = branch.
    /// </summary>
    public const short TotalStages = 2;

    public static short PickBranch(decimal stagePercent, decimal branchThreshold) =>
        stagePercent >= branchThreshold ? HardBranchStage : EasyBranchStage;

    /// <summary>Which question stage to serve for the attempt's current progress.</summary>
    public static short WantedStage(short currentStage, short? branchStage) =>
        currentStage <= 1 ? RoutingStage : (branchStage ?? EasyBranchStage);

    /// <summary>True when the attempt has completed the final round (round 2).</summary>
    public static bool IsLastStage(short currentStage) => currentStage >= TotalStages;
}
