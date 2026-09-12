using System.Security.Claims;
using Helix.Infrastructure;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.UnitTests.Authorization;

/// <summary>
/// Locks the authorization contract owned by Member 5:
/// policies must be registered, and role claims issued in canonical
/// PascalCase (matching Roles.*, DB enum names and frontend ROLES)
/// must satisfy them.
/// </summary>
public class AuthorizationPolicyTests
{
    private readonly IAuthorizationService _authService;

    public AuthorizationPolicyTests()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Host=localhost;Database=helix_test",
                ["Jwt:Secret"] = "TestSecretKeyMustBeAtLeast32CharactersLong!",
                ["Jwt:Issuer"] = "Helix.Test",
                ["Jwt:Audience"] = "Helix.Test.Client"
            })
            .Build();

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddInfrastructureServices(configuration);

        _authService = services.BuildServiceProvider().GetRequiredService<IAuthorizationService>();
    }

    public static TheoryData<string, string, bool> PolicyRoleMatrix => new()
    {
        // AdminOnly
        { Policies.AdminOnly, "Admin", true },
        { Policies.AdminOnly, "Coordinator", false },
        { Policies.AdminOnly, "Mentor", false },
        { Policies.AdminOnly, "Student", false },
        { Policies.AdminOnly, "HopeSchoolRepresentative", false },
        // CoordinatorOrAbove
        { Policies.CoordinatorOrAbove, "Admin", true },
        { Policies.CoordinatorOrAbove, "Coordinator", true },
        { Policies.CoordinatorOrAbove, "Mentor", false },
        { Policies.CoordinatorOrAbove, "Student", false },
        { Policies.CoordinatorOrAbove, "HopeSchoolRepresentative", false },
        // MentorOrAbove
        { Policies.MentorOrAbove, "Admin", true },
        { Policies.MentorOrAbove, "Coordinator", true },
        { Policies.MentorOrAbove, "Mentor", true },
        { Policies.MentorOrAbove, "Student", false },
        { Policies.MentorOrAbove, "HopeSchoolRepresentative", false },
        // StudentOrAbove (internal hierarchy only — Hope School rep is excluded)
        { Policies.StudentOrAbove, "Admin", true },
        { Policies.StudentOrAbove, "Coordinator", true },
        { Policies.StudentOrAbove, "Mentor", true },
        { Policies.StudentOrAbove, "Student", true },
        { Policies.StudentOrAbove, "HopeSchoolRepresentative", false },
    };

    [Theory]
    [MemberData(nameof(PolicyRoleMatrix))]
    public async Task AuthorizeAsync_PolicyRoleMatrix_ReturnsExpectedResult(
        string policy, string roleClaimValue, bool expected)
    {
        // Arrange — principal mirrors exactly what TokenService emits.
        var user = new ClaimsPrincipal(new ClaimsIdentity(
            new[] { new Claim(ClaimTypes.Role, roleClaimValue) }, "Test"));

        // Act
        var result = await _authService.AuthorizeAsync(user, resource: null, policy);

        // Assert
        Assert.Equal(expected, result.Succeeded);
    }

    [Fact]
    public async Task AuthorizeAsync_UnknownPolicy_ThrowsInvalidOperationException()
    {
        // Arrange
        var user = new ClaimsPrincipal(new ClaimsIdentity(
            new[] { new Claim(ClaimTypes.Role, "Admin") }, "Test"));

        // Act & Assert — proves policies resolve by name (the original missing-registration bug).
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            _authService.AuthorizeAsync(user, resource: null, "NoSuchPolicy"));
    }
}
