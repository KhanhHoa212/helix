using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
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
        var tokenString = _tokenService.GenerateAccessToken(101, "test@helix.edu.vn", inputRole);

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
}
