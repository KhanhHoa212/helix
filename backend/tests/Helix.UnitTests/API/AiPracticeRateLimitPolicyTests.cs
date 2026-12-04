using System.Reflection;
using Helix.API.Controllers;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.UnitTests.API;

/// <summary>Every practice set is a paid AI call, so the endpoint that writes one has a per-user quota.</summary>
public class AiPracticeRateLimitPolicyTests
{
    [Fact]
    public void PracticeGenerationEndpoint_HasTheAiGenerationQuota()
    {
        var method = typeof(StudentAiPracticeController).GetMethod(
            nameof(StudentAiPracticeController.GenerateMistakeWorkout), BindingFlags.Public | BindingFlags.Instance)!;

        var attribute = method.GetCustomAttribute<EnableRateLimitingAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(RateLimitingPolicies.AiGeneration, attribute.PolicyName);
    }
}
