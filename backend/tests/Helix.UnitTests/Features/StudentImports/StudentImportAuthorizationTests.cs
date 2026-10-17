using System.Reflection;
using System.Security.Claims;
using Helix.API.Controllers;
using Helix.Infrastructure;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportAuthorizationTests : IDisposable
{
    private readonly ServiceProvider _services;

    public StudentImportAuthorizationTests()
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
            foreach (var role in roles)
            {
                foreach (var endpoint in new[] { nameof(StudentImportsController.DownloadTemplate), nameof(StudentImportsController.ValidateFile), nameof(StudentImportsController.Submit) })
                    cases.Add(endpoint, role, role == Roles.HopeSchoolRepresentative);
                foreach (var endpoint in new[] { nameof(StudentImportsController.GetBatches), nameof(StudentImportsController.GetDetail) })
                    cases.Add(endpoint, role, role is Roles.Admin or Roles.Coordinator or Roles.HopeSchoolRepresentative);
                foreach (var endpoint in new[] { nameof(StudentImportsController.Approve), nameof(StudentImportsController.Reject) })
                    cases.Add(endpoint, role, role is Roles.Admin or Roles.Coordinator);
            }
            return cases;
        }
    }

    [Theory]
    [MemberData(nameof(EndpointRoleMatrix))]
    public async Task Authorize_ControllerAndActionPoliciesCombined_AllowExactlyTheIntendedRoles(string action, string role, bool expected)
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, role)], "Test"));
        var policy = await PolicyFor(action);

        var result = await _services.GetRequiredService<IAuthorizationService>()
            .AuthorizeAsync(principal, null, policy);

        Assert.Equal(expected, result.Succeeded);
    }

    [Theory]
    [InlineData(nameof(StudentImportsController.DownloadTemplate))]
    [InlineData(nameof(StudentImportsController.ValidateFile))]
    [InlineData(nameof(StudentImportsController.Submit))]
    [InlineData(nameof(StudentImportsController.GetBatches))]
    [InlineData(nameof(StudentImportsController.GetDetail))]
    [InlineData(nameof(StudentImportsController.Approve))]
    [InlineData(nameof(StudentImportsController.Reject))]
    public async Task Authorize_AnonymousCaller_IsDenied(string action)
    {
        var result = await _services.GetRequiredService<IAuthorizationService>().AuthorizeAsync(
            new ClaimsPrincipal(new ClaimsIdentity()), null, await PolicyFor(action));

        Assert.False(result.Succeeded);
    }

    private async Task<AuthorizationPolicy> PolicyFor(string action)
    {
        var controller = typeof(StudentImportsController);
        var attributes = controller.GetCustomAttributes<AuthorizeAttribute>(inherit: true)
            .Concat(controller.GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true));
        return (await AuthorizationPolicy.CombineAsync(_services.GetRequiredService<IAuthorizationPolicyProvider>(), attributes))!;
    }

    public void Dispose() => _services.Dispose();
}
