using Helix.Application.Features.Assessments;

namespace Helix.UnitTests.Features.Assessments;

public class AssessmentStagingTests
{
    [Theory]
    [InlineData(80, 50, 3)]
    [InlineData(50, 50, 3)]
    [InlineData(49.99, 50, 2)]
    [InlineData(0, 50, 2)]
    public void PickBranch_WhenStagePercentGiven_RoutesCorrectly(
        decimal stagePercent, decimal threshold, short expected)
    {
        // Act
        var branch = AssessmentStaging.PickBranch(stagePercent, threshold);

        // Assert
        Assert.Equal(expected, branch);
    }

    [Theory]
    [InlineData(1, null, 1)]
    [InlineData(2, 2, 2)]
    [InlineData(2, 3, 3)]
    [InlineData(2, null, 2)]
    public void WantedStage_WhenProgressGiven_ServesCorrectStage(
        int current, int? branch, int expected)
    {
        // Act
        var wanted = AssessmentStaging.WantedStage((short)current, (short?)branch);

        // Assert
        Assert.Equal((short)expected, wanted);
    }

    [Theory]
    [InlineData(1, false)]
    [InlineData(2, true)]
    [InlineData(3, true)]
    public void IsLastStage_WhenStageGiven_ReturnsExpected(short stage, bool expected)
    {
        Assert.Equal(expected, AssessmentStaging.IsLastStage(stage));
    }
}
