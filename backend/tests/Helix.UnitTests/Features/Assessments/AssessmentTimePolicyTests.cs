using Helix.Application.Features.Assessments;

namespace Helix.UnitTests.Features.Assessments;

public class AssessmentTimePolicyTests
{
    [Fact]
    public void GetEffectiveExpiresAt_WhenDeadlineIsEarlier_UsesDeadline()
    {
        // Arrange
        var startedAt = new DateTimeOffset(2026, 9, 19, 10, 0, 0, TimeSpan.Zero);
        var deadline = startedAt.AddMinutes(20);

        // Act
        var expiresAt = AssessmentTimePolicy.GetEffectiveExpiresAt(startedAt, 60, deadline);

        // Assert
        Assert.Equal(deadline, expiresAt);
    }

    [Fact]
    public void IsAttemptExpired_WhenNowEqualsEffectiveExpiry_ReturnsTrue()
    {
        // Arrange
        var startedAt = new DateTimeOffset(2026, 9, 19, 10, 0, 0, TimeSpan.Zero);
        var now = startedAt.AddMinutes(30);

        // Act
        var expired = AssessmentTimePolicy.IsAttemptExpired(now, startedAt, 30, null);

        // Assert
        Assert.True(expired);
    }

    [Fact]
    public void IsAttemptExpired_WhenBeforeTimeLimit_ReturnsFalse()
    {
        // Arrange
        var startedAt = new DateTimeOffset(2026, 9, 19, 10, 0, 0, TimeSpan.Zero);
        var now = startedAt.AddMinutes(29);

        // Act
        var expired = AssessmentTimePolicy.IsAttemptExpired(now, startedAt, 30, null);

        // Assert
        Assert.False(expired);
    }
}
