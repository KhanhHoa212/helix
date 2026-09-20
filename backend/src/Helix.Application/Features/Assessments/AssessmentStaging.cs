namespace Helix.Application.Features.Assessments;

/// <summary>
/// Poor-man's CAT routing: stage 1 is the routing stage;
/// scoring at/above the branch threshold routes to the hard branch (stage 3),
/// otherwise to the easy branch (stage 2).
/// </summary>
public static class AssessmentStaging
{
    public const short RoutingStage = 1;
    public const short EasyBranchStage = 2;
    public const short HardBranchStage = 3;
    public const short TotalStages = 2;

    public static short PickBranch(decimal stagePercent, decimal branchThreshold) =>
        stagePercent >= branchThreshold ? HardBranchStage : EasyBranchStage;

    /// <summary>Which question stage to serve for the attempt's current progress.</summary>
    public static short WantedStage(short currentStage, short? branchStage) =>
        currentStage <= 1 ? RoutingStage : (branchStage ?? EasyBranchStage);

    public static bool IsLastStage(short currentStage) => currentStage >= TotalStages;
}
