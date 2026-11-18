using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Helix.Application.Contracts.Identity;
using Helix.Infrastructure.Identity;
using Helix.Shared.Constants;
using Microsoft.Extensions.Configuration;

namespace Helix.UnitTests.Services;

public class TokenServiceTests
{
    private readonly IConfiguration _configuration;
    private readonly TokenService _tokenService;

    public TokenServiceTests()
    {
        var inMemorySettings = new Dictionary<string, string?>
        {
            { "Jwt:Secret", "ThisIsAVeryLongSuperSecretKeyForHelixTesting1234567890!" },
            { "Jwt:Issuer", "HelixIssuer" },
            { "Jwt:Audience", "HelixAudience" },
            { "Jwt:ExpiryInMinutes", "60" }
        };

        _configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(inMemorySettings)
            .Build();

        _tokenService = new TokenService(_configuration);
    }

    [Theory]
    [InlineData("coordinator", Roles.Coordinator)]
    [InlineData("Coordinator", Roles.Coordinator)]
    [InlineData("admin", Roles.Admin)]
    [InlineData("mentor", Roles.Mentor)]
    [InlineData("student", Roles.Student)]
    public void GenerateAccessToken_EmitsCanonicalAndLowercaseRoleClaims(string inputRole, string expectedCanonicalRole)
    {
        // Act
        var tokenString = _tokenService.GenerateAccessToken(101, "test@helix.edu.vn", inputRole, 3);

        // Assert
        var handler = new JwtSecurityTokenHandler();
        var token = handler.ReadJwtToken(tokenString);

        var roleClaims = token.Claims
            .Where(c => c.Type == ClaimTypes.Role || c.Type == "role")
            .Select(c => c.Value)
            .ToList();

        Assert.Contains(expectedCanonicalRole, roleClaims);
        Assert.Contains(expectedCanonicalRole.ToLowerInvariant(), roleClaims);
    }

    [Fact]
    public void GenerateAccessToken_CarriesSecurityVersionClaim()
    {
        var tokenString = _tokenService.GenerateAccessToken(101, "test@helix.edu.vn", "student", 7);

        var token = new JwtSecurityTokenHandler().ReadJwtToken(tokenString);

        Assert.Equal("7", Assert.Single(token.Claims, c => c.Type == ITokenService.SecurityVersionClaim).Value);
    }

    [Fact]
    public void HashRefreshToken_IsDeterministicSha256LowercaseHex()
    {
        // Act
        var first = _tokenService.HashRefreshToken("refresh-token-abc");
        var second = _tokenService.HashRefreshToken("refresh-token-abc");

        // Assert — 64 lowercase hex chars, stable per input.
        Assert.Equal(64, first.Length);
        Assert.Equal(first, first.ToLowerInvariant());
        Assert.Matches("^[0-9a-f]{64}$", first);
        Assert.Equal(first, second);
    }

    [Fact]
    public void HashRefreshToken_DistinctInputs_ProduceDistinctHashes()
    {
        // Act
        var first = _tokenService.HashRefreshToken("token-one");
        var second = _tokenService.HashRefreshToken("token-two");

        // Assert
        Assert.NotEqual(first, second);
    }

    [Fact]
    public void GenerateRefreshToken_HashesToSameValue()
    {
        // Arrange — generated tokens are unique but must round-trip through the hash.
        var token = _tokenService.GenerateRefreshToken();

        // Act
        var hash = _tokenService.HashRefreshToken(token);

        // Assert
        Assert.Equal(64, hash.Length);
        Assert.NotEqual(token, hash);
    }
}
