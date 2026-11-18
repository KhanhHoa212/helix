using System.Security.Claims;
using Helix.API.Controllers;
using Helix.Infrastructure;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

public class HopeSchoolAuthorizationTests : IDisposable
{
    private readonly ServiceProvider _services;

    public HopeSchoolAuthorizationTests()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = "Host=localhost;Database=metadata_only",
            ["Jwt:Secret"] = "TestSecretKeyMustBeAtLeast32CharactersLong!",
            ["Jwt:Issuer"] = "Helix.Test",
            ["Jwt:Audience"] = "Helix.Test.Client"
        }).Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddInfrastructureServices(
            configuration,
            Mock.Of<IHostEnvironment>(environment => environment.EnvironmentName == "Development"));
        _services = services.BuildServiceProvider();
    }

    public static TheoryData<string, string, bool> EndpointRoleMatrix
    {
        get
        {
            var cases = new TheoryData<string, string, bool>();
            var roles = new[] { Roles.Admin, Roles.Coordinator, Roles.HopeSchoolRepresentative, Roles.Mentor, Roles.Student };
            var endpoints = new[]
            {
                nameof(HopeSchoolController.GetSummary),
                nameof(HopeSchoolController.GetStudents),
                nameof(HopeSchoolController.GetPrograms)
            };

            // The class workspace and dashboard reads are for the Hope School representative only.
            var hopeOnlyEndpoints = new[]
            {
                nameof(HopeSchoolController.GetToday),
                nameof(HopeSchoolController.GetAttention),
                nameof(HopeSchoolController.GetStudentAttendance),
                nameof(HopeSchoolController.GetStudentGradebook),
                nameof(HopeSchoolController.GetClasses),
                nameof(HopeSchoolController.GetClass),
                nameof(HopeSchoolController.GetClassSession),
                nameof(HopeSchoolController.GetClassStudent),
                nameof(HopeSchoolController.GetClassMaterialUrl),
                nameof(HopeSchoolController.ExportClass)
            };

            foreach (var role in roles)
            {
                var allowed = role is Roles.Admin or Roles.Coordinator or Roles.HopeSchoolRepresentative;
                foreach (var endpoint in endpoints)
                {
                    cases.Add(endpoint, role, allowed);
                }
                foreach (var endpoint in hopeOnlyEndpoints)
                {
                    cases.Add(endpoint, role, role == Roles.HopeSchoolRepresentative);
                }
            }
            return cases;
        }
    }

    [Theory]
    [MemberData(nameof(EndpointRoleMatrix))]
    public async Task Authorize_ControllerAndActionPolicies_AllowOnlyAuthorizedRoles(string action, string role, bool expected)
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, role)], "Test"));
        var policy = await PolicyFor(action);

        var result = await _services.GetRequiredService<IAuthorizationService>()
            .AuthorizeAsync(principal, null, policy);

        Assert.Equal(expected, result.Succeeded);
    }

    private async Task<AuthorizationPolicy> PolicyFor(string action)
    {
        var provider = _services.GetRequiredService<IAuthorizationPolicyProvider>();
        var builder = new AuthorizationPolicyBuilder();

        var controllerAttr = typeof(HopeSchoolController).GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>();
        var actionAttr = typeof(HopeSchoolController).GetMethod(action)!.GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>();

        foreach (var attr in controllerAttr.Concat(actionAttr))
        {
            if (attr.Policy is not null)
            {
                var policy = await provider.GetPolicyAsync(attr.Policy);
                if (policy is not null) builder.Combine(policy);
            }
            if (attr.Roles is not null)
            {
                builder.RequireRole(attr.Roles.Split(',').Select(r => r.Trim()));
            }
            if (attr.Policy is null && attr.Roles is null)
            {
                builder.RequireAuthenticatedUser();
            }
        }

        return builder.Build();
    }

    public void Dispose() => _services.Dispose();
}
