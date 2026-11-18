using Helix.Infrastructure.Identity;
using Microsoft.Extensions.Configuration;

namespace Helix.UnitTests.Services;

public class JwtSettingsTests
{
    private static IConfiguration Config(string? expiry) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [JwtSettings.ExpiryKey] = expiry })
            .Build();

    [Theory]
    [InlineData("1", 1)]
    [InlineData("15", 15)]
    [InlineData("60", 60)]
    public void AccessTokenMinutes_ValidValue_IsUsed(string raw, int expected)
    {
        Assert.Equal(expected, JwtSettings.AccessTokenMinutes(Config(raw)));
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-5")]
    [InlineData("61")]
    [InlineData("1440")]
    [InlineData("15.5")]
    [InlineData("abc")]
    public void Validate_InvalidValue_FailsAtStartup(string raw)
    {
        Assert.Throws<InvalidOperationException>(() => JwtSettings.Validate(Config(raw), isDevelopment: true));
        Assert.Throws<InvalidOperationException>(() => JwtSettings.Validate(Config(raw), isDevelopment: false));
    }

    [Fact]
    public void Validate_Missing_UsesDefaultOnlyInDevelopment()
    {
        JwtSettings.Validate(Config(null), isDevelopment: true);
        Assert.Equal(JwtSettings.DefaultAccessTokenMinutes, JwtSettings.AccessTokenMinutes(Config(null)));

        Assert.Throws<InvalidOperationException>(() => JwtSettings.Validate(Config(null), isDevelopment: false));
    }
}
