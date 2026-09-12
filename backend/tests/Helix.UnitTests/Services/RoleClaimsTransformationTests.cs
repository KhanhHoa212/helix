using System.Security.Claims;
using Helix.Infrastructure.Identity;
using Helix.Shared.Constants;

namespace Helix.UnitTests.Services;

public class RoleClaimsTransformationTests
{
    private readonly RoleClaimsTransformation _transformation = new();

    [Theory]
    [InlineData("coordinator", Roles.Coordinator)]
    [InlineData("admin", Roles.Admin)]
    [InlineData("mentor", Roles.Mentor)]
    [InlineData("student", Roles.Student)]
    [InlineData("hope_school_representative", Roles.HopeSchoolRepresentative)]
    public async Task TransformAsync_WhenLowercaseRoleClaimProvided_AddsPascalCaseCanonicalRole(
        string incomingRole,
        string expectedRole)
    {
        // Arrange
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, "1"),
            new(ClaimTypes.Role, incomingRole)
        };
        var identity = new ClaimsIdentity(claims, "TestAuth");
        var principal = new ClaimsPrincipal(identity);

        // Act
        var result = await _transformation.TransformAsync(principal);

        // Assert
        Assert.True(result.IsInRole(expectedRole));
        Assert.True(result.IsInRole(incomingRole));
    }

    [Fact]
    public async Task TransformAsync_WhenUnauthenticated_DoesNotModify()
    {
        // Arrange
        var identity = new ClaimsIdentity(); // Unauthenticated
        var principal = new ClaimsPrincipal(identity);

        // Act
        var result = await _transformation.TransformAsync(principal);

        // Assert
        Assert.False(result.Identity?.IsAuthenticated);
        Assert.Empty(result.Claims);
    }
}
