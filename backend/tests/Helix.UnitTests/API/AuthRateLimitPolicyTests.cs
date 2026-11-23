using System.Reflection;
using Helix.API.Controllers;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.UnitTests.API;

/// <summary>
/// Sign-in must have a quota sized for a class behind one school NAT address, while account
/// recovery (which sends email) keeps a strict one. Guards against re-merging the policies.
/// </summary>
public class AuthRateLimitPolicyTests
{
    [Theory]
    [InlineData(nameof(AuthController.Login), RateLimitingPolicies.Auth)]
    [InlineData(nameof(AuthController.GoogleLogin), RateLimitingPolicies.Auth)]
    [InlineData(nameof(AuthController.ForgotPassword), RateLimitingPolicies.AuthRecovery)]
    [InlineData(nameof(AuthController.ResetPassword), RateLimitingPolicies.AuthRecovery)]
    [InlineData(nameof(AuthController.SetupPassword), RateLimitingPolicies.AuthRecovery)]
    [InlineData(nameof(AuthController.RefreshToken), RateLimitingPolicies.AuthSession)]
    [InlineData(nameof(AuthController.Logout), RateLimitingPolicies.AuthSession)]
    public void AuthEndpoint_UsesItsRateLimitPolicy(string action, string policy)
    {
        var method = typeof(AuthController).GetMethod(action, BindingFlags.Public | BindingFlags.Instance)!;

        var attribute = method.GetCustomAttribute<EnableRateLimitingAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(policy, attribute.PolicyName);
    }
}
