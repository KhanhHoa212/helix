using Helix.Application.Features.Lookups;

namespace Helix.UnitTests.Features.Lookups;

public class LearningProfileLookupsTests
{
    [Fact]
    public void LearningLevels_ContainsCefrValues()
    {
        // Arrange
        string[] expected = ["Beginner", "A1", "A2", "B1", "B2", "C1"];

        // Act
        var values = LearningProfileLookups.LearningLevels.Select(x => x.Value).ToList();

        // Assert
        Assert.Equal(expected, values);
    }

    [Fact]
    public void DeviceOptions_ContainsExpectedValues()
    {
        // Arrange
        string[] expected = ["Laptop", "Smartphone", "Headset", "Stable Internet"];

        // Act
        var values = LearningProfileLookups.DeviceOptions.Select(x => x.Value).ToList();

        // Assert
        Assert.Equal(expected, values);
    }

    [Fact]
    public void ScheduleOptions_ContainsLegacyValues_ForBackwardCompatibility()
    {
        // Arrange — values must stay identical to legacy frontend hard-coded strings.
        string[] expected = ["Tối 2-4-6", "Tối 3-5-7", "Sáng T7-CN", "Tối T7-CN"];

        // Act
        var values = LearningProfileLookups.ScheduleOptions.Select(x => x.Value).ToList();

        // Assert
        Assert.Equal(expected, values);
    }

    [Fact]
    public void ScheduleOptions_EachHasStructuredMetadata_ForFutureMatching()
    {
        // Arrange & Act
        var options = LearningProfileLookups.ScheduleOptions;

        // Assert
        Assert.All(options, x =>
        {
            Assert.False(string.IsNullOrWhiteSpace(x.Label));
            Assert.NotEmpty(x.Days);
            Assert.False(string.IsNullOrWhiteSpace(x.TimeSlot));
        });
    }
}
