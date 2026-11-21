using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;
using Npgsql;

namespace Helix.UnitTests.Services;

// EnableRetryOnFailure made every ExecuteLockedAsync write fail with "does not support user-initiated transactions".
public class DatabaseExecutionStrategyTests
{
    private static ApplicationDbContext CreateConfiguredContext(out ServiceProvider provider, params (string Key, string Value)[] extra)
    {
        var settings = new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = new string('x', 64),
            ["BackgroundJobs:Enabled"] = "false",
            ["ConnectionStrings:DefaultConnection"] = "Host=db.example.invalid;Database=postgres;Username=app;Password=secret",
        };
        foreach (var (key, value) in extra) settings[key] = value;
        var environment = new Mock<IHostEnvironment>();
        environment.SetupGet(item => item.EnvironmentName).Returns(Environments.Development);
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddInfrastructureServices(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), environment.Object);
        provider = services.BuildServiceProvider();
        return provider.CreateScope().ServiceProvider.GetRequiredService<ApplicationDbContext>();
    }

    [Fact]
    public void ConfiguredContext_DoesNotRetry_SoApplicationTransactionsAreAllowed()
    {
        using var context = CreateConfiguredContext(out var provider);
        using (provider)
            Assert.False(context.Database.CreateExecutionStrategy().RetriesOnFailure);
    }

    [Fact]
    public void ConfiguredContext_UsesTheKeepAliveFromSettings()
    {
        using var context = CreateConfiguredContext(out var provider, ("Database:KeepAliveSeconds", "30"));
        using (provider)
            Assert.Equal(30, new NpgsqlConnectionStringBuilder(context.Database.GetConnectionString()).KeepAlive);
    }
}
