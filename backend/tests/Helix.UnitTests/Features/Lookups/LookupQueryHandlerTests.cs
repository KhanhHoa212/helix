using Helix.Application.Features.Lookups.Queries.GetDeviceOptions;
using Helix.Application.Features.Lookups.Queries.GetLearningLevels;
using Helix.Application.Features.Lookups.Queries.GetScheduleOptions;

namespace Helix.UnitTests.Features.Lookups;

public class LookupQueryHandlerTests
{
    [Fact]
    public async Task GetLearningLevels_WithNoParams_ReturnsCanonicalList()
    {
        // Arrange
        var handler = new GetLearningLevelsQueryHandler();

        // Act
        var result = await handler.Handle(new GetLearningLevelsQuery(), CancellationToken.None);

        // Assert
        Assert.NotEmpty(result);
        Assert.Contains(result, x => x.Value == "A1");
    }

    [Fact]
    public async Task GetDeviceOptions_WithNoParams_ReturnsCanonicalList()
    {
        // Arrange
        var handler = new GetDeviceOptionsQueryHandler();

        // Act
        var result = await handler.Handle(new GetDeviceOptionsQuery(), CancellationToken.None);

        // Assert
        Assert.NotEmpty(result);
        Assert.Contains(result, x => x.Value == "Laptop");
    }

    [Fact]
    public async Task GetScheduleOptions_WithNoParams_ReturnsCanonicalList()
    {
        // Arrange
        var handler = new GetScheduleOptionsQueryHandler();

        // Act
        var result = await handler.Handle(new GetScheduleOptionsQuery(), CancellationToken.None);

        // Assert
        Assert.NotEmpty(result);
        Assert.Contains(result, x => x.Value == "Tối 2-4-6");
    }
}
