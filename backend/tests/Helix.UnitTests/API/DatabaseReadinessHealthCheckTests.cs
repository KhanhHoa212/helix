using Helix.API.HealthChecks;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Moq;

namespace Helix.UnitTests.API;

public class DatabaseReadinessHealthCheckTests
{
    [Theory]
    [InlineData(true, HealthStatus.Healthy)]
    [InlineData(false, HealthStatus.Unhealthy)]
    public async Task CheckHealth_DatabaseConnectivity_ReturnsTruthfulStatus(bool reachable, HealthStatus expected)
    {
        var context = new Mock<ApplicationDbContext>(new DbContextOptions<ApplicationDbContext>());
        var database = new Mock<DatabaseFacade>(context.Object);
        database.Setup(item => item.CanConnectAsync(It.IsAny<CancellationToken>())).ReturnsAsync(reachable);
        context.SetupGet(item => item.Database).Returns(database.Object);
        var result = await new DatabaseReadinessHealthCheck(context.Object).CheckHealthAsync(new HealthCheckContext());
        Assert.Equal(expected, result.Status);
        database.Verify(item => item.CanConnectAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task CheckHealth_ProviderFailure_DoesNotExposePrivateDetails()
    {
        var context = new Mock<ApplicationDbContext>(new DbContextOptions<ApplicationDbContext>());
        var database = new Mock<DatabaseFacade>(context.Object);
        database.Setup(item => item.CanConnectAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("private-connection-marker"));
        context.SetupGet(item => item.Database).Returns(database.Object);
        var result = await new DatabaseReadinessHealthCheck(context.Object).CheckHealthAsync(new HealthCheckContext());
        Assert.Equal(HealthStatus.Unhealthy, result.Status);
        Assert.DoesNotContain("private-connection-marker", result.Description);
        Assert.Null(result.Exception);
        Assert.Empty(result.Data);
    }
}
