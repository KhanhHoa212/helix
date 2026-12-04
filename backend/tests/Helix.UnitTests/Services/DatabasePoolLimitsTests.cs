using Helix.Infrastructure;
using Microsoft.Extensions.Configuration;
using Npgsql;

namespace Helix.UnitTests.Services;

public class DatabasePoolLimitsTests
{
    private const string Plain = "Host=db.example.invalid;Port=5432;Database=postgres;Username=app;Password=secret";

    private static IConfiguration Settings(params (string Key, string Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.ToDictionary(v => v.Key, v => (string?)v.Value)).Build();

    [Fact]
    public void ApplyPoolLimits_WithoutDatabaseSettings_ReturnsTheConnectionStringUntouched()
    {
        Assert.Equal(Plain, DependencyInjection.ApplyPoolLimits(Plain, Settings()));
    }

    [Fact]
    public void ApplyPoolLimits_WithConfiguredLimits_CapsThePoolAndKeepsEverythingElse()
    {
        var result = DependencyInjection.ApplyPoolLimits(Plain,
            Settings(("Database:MaxPoolSize", "5"), ("Database:ConnectionIdleLifetimeSeconds", "15")));

        var parsed = new NpgsqlConnectionStringBuilder(result);
        Assert.Equal(5, parsed.MaxPoolSize);
        Assert.Equal(15, parsed.ConnectionIdleLifetime);
        Assert.Equal("db.example.invalid", parsed.Host);
        Assert.Equal(5432, parsed.Port);
        Assert.Equal("app", parsed.Username);
        Assert.Equal("secret", parsed.Password);
    }

    [Theory]
    [InlineData("Maximum Pool Size=8", 8)]
    [InlineData("MaxPoolSize=7", 7)]
    public void ApplyPoolLimits_WhenTheConnectionStringAlreadySetsThePool_KeepsThatValue(string written, int expected)
    {
        var result = DependencyInjection.ApplyPoolLimits($"{Plain};{written}", Settings(("Database:MaxPoolSize", "5")));

        Assert.Equal(expected, new NpgsqlConnectionStringBuilder(result).MaxPoolSize);
    }

    [Fact]
    public void ApplyPoolLimits_WhenOnlyIdleLifetimeIsConfigured_DoesNotTouchTheDefaultPoolSize()
    {
        var result = DependencyInjection.ApplyPoolLimits(Plain, Settings(("Database:ConnectionIdleLifetimeSeconds", "20")));

        var parsed = new NpgsqlConnectionStringBuilder(result);
        Assert.Equal(20, parsed.ConnectionIdleLifetime);
        Assert.Equal(new NpgsqlConnectionStringBuilder(Plain).MaxPoolSize, parsed.MaxPoolSize);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-3")]
    public void ApplyPoolLimits_WithNonPositiveLimits_IgnoresThem(string value)
    {
        Assert.Equal(Plain, DependencyInjection.ApplyPoolLimits(Plain,
            Settings(("Database:MaxPoolSize", value), ("Database:ConnectionIdleLifetimeSeconds", value))));
    }

    [Fact]
    public void ApplyPoolLimits_WithKeepAlive_SetsTcpKeepAlive()
    {
        var parsed = new NpgsqlConnectionStringBuilder(
            DependencyInjection.ApplyPoolLimits(Plain, Settings(("Database:KeepAliveSeconds", "30"))));
        Assert.Equal(30, parsed.KeepAlive);
        Assert.Equal(new NpgsqlConnectionStringBuilder(Plain).MaxPoolSize, parsed.MaxPoolSize);
    }

    [Fact]
    public void ApplyPoolLimits_WhenTheConnectionStringAlreadySetsKeepAlive_KeepsThatValue()
    {
        var result = DependencyInjection.ApplyPoolLimits($"{Plain};Keepalive=10", Settings(("Database:KeepAliveSeconds", "30")));
        Assert.Equal(10, new NpgsqlConnectionStringBuilder(result).KeepAlive);
    }

    [Fact]
    public void ApplyPoolLimits_WithSpecialCharactersInThePassword_PreservesThemExactly()
    {
        const string password = "a;b=c\"d'e";
        var source = new NpgsqlConnectionStringBuilder(Plain) { Password = password }.ConnectionString;

        var result = DependencyInjection.ApplyPoolLimits(source, Settings(("Database:MaxPoolSize", "5")));

        Assert.Equal(password, new NpgsqlConnectionStringBuilder(result).Password);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ApplyPoolLimits_WithoutAConnectionString_ReturnsItAsIs(string? connectionString)
    {
        Assert.Equal(connectionString, DependencyInjection.ApplyPoolLimits(connectionString, Settings(("Database:MaxPoolSize", "5"))));
    }

    [Theory]
    [InlineData("2", "5", 2)]
    [InlineData("9", "5", 5)] // never above the maximum
    public void ApplyPoolLimits_WithAMinimum_KeepsThatManyConnections(string minimum, string maximum, int expected)
    {
        var result = DependencyInjection.ApplyPoolLimits(Plain,
            Settings(("Database:MinPoolSize", minimum), ("Database:MaxPoolSize", maximum)));

        Assert.Equal(expected, new NpgsqlConnectionStringBuilder(result).MinPoolSize);
    }
}
