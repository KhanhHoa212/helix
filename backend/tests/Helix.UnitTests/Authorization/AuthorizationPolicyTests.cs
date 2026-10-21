using System.Security.Claims;
using Helix.Infrastructure;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.Authorization;

/// <summary>
/// Locks the authorization contract:
/// policies must be registered, and role claims issued in canonical
/// using the values defined by Roles must satisfy them.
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
        services.AddInfrastructureServices(
            configuration,
            Mock.Of<IHostEnvironment>(environment => environment.EnvironmentName == "Development"));

        _authService = services.BuildServiceProvider().GetRequiredService<IAuthorizationService>();
    }

    public static TheoryData<string, string, bool> PolicyRoleMatrix => new()
    {
        // AdminOnly
        { Policies.AdminOnly, Roles.Admin, true },
        { Policies.AdminOnly, Roles.Coordinator, false },
        { Policies.AdminOnly, Roles.Mentor, false },
        { Policies.AdminOnly, Roles.Student, false },
        { Policies.AdminOnly, Roles.HopeSchoolRepresentative, false },
        // CoordinatorOrAbove
        { Policies.CoordinatorOrAbove, Roles.Admin, true },
        { Policies.CoordinatorOrAbove, Roles.Coordinator, true },
        { Policies.CoordinatorOrAbove, Roles.Mentor, false },
        { Policies.CoordinatorOrAbove, Roles.Student, false },
        { Policies.CoordinatorOrAbove, Roles.HopeSchoolRepresentative, false },
        // MentorOrAbove
        { Policies.MentorOrAbove, Roles.Admin, true },
        { Policies.MentorOrAbove, Roles.Coordinator, true },
        { Policies.MentorOrAbove, Roles.Mentor, true },
        { Policies.MentorOrAbove, Roles.Student, false },
        { Policies.MentorOrAbove, Roles.HopeSchoolRepresentative, false },
        // StudentOrAbove (internal hierarchy only — Hope School rep is excluded)
        { Policies.StudentOrAbove, Roles.Admin, true },
        { Policies.StudentOrAbove, Roles.Coordinator, true },
        { Policies.StudentOrAbove, Roles.Mentor, true },
        { Policies.StudentOrAbove, Roles.Student, true },
        { Policies.StudentOrAbove, Roles.HopeSchoolRepresentative, false },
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
            new[] { new Claim(ClaimTypes.Role, Roles.Admin) }, "Test"));

        // Act & Assert — proves policies resolve by name (the original missing-registration bug).
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            _authService.AuthorizeAsync(user, resource: null, "NoSuchPolicy"));
    }
}
