using Helix.API.Extensions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.API;

public class FrontendHostingTests
{
    [Theory]
    [InlineData("", true)]
    [InlineData("login", true)]
    [InlineData("coordinator/classes/1/students", true)]
    [InlineData("auth/setup-password", true)]
    [InlineData("apiary", true)]
    [InlineData("api", false)]
    [InlineData("API/programs", false)]
    [InlineData("hubs/notifications", false)]
    [InlineData("health/ready", false)]
    [InlineData("swagger", false)]
    [InlineData("assets/missing", false)]
    [InlineData("templates/missing", false)]
    [InlineData("licenses/missing", false)]
    [InlineData(".git/config", false)]
    [InlineData(".env", false)]
    public void SpaPolicy_ReservedPaths_NeverReturnReact(string path, bool expected)
    {
        Assert.Equal(expected, FrontendRoutePolicy.IsSpaPath("/" + path));
    }

    [Theory]
    [InlineData("/maintenance", true)]
    [InlineData("/maintenance/", true)]
    [InlineData("/Maintenance", true)]
    [InlineData("/maintenance.html", false)]
    [InlineData("/maintenance/x", false)]
    [InlineData("/maintenance-reports", false)]
    [InlineData("/api/maintenance", false)]
    public void RoutePolicy_MaintenancePagePath(string path, bool expected)
    {
        Assert.Equal(expected, FrontendRoutePolicy.IsMaintenancePagePath(path));
    }

    [Theory]
    [InlineData("/index.html", "index.html", false)]
    [InlineData("/assets/index-Abcd1234.js", "index-Abcd1234.js", true)]
    [InlineData("/assets/index-Abcd1234.css", "index-Abcd1234.css", true)]
    [InlineData("/assets/roles/mentor-dashboard.jpg", "mentor-dashboard.jpg", false)]
    [InlineData("/assets/logo.svg", "logo.svg", false)]
    [InlineData("/templates/helix-exercise-template.docx", "helix-exercise-template.docx", false)]
    public void CacheHeaders_OnlyFingerprintBundles_AreImmutable(string path, string name, bool immutable)
    {
        var context = new DefaultHttpContext();
        context.Request.Path = path;
        var file = new Mock<IFileInfo>();
        file.SetupGet(item => item.Name).Returns(name);
        FrontendHostingExtensions.ApplyStaticCacheHeaders(new StaticFileResponseContext(context, file.Object));
        Assert.Equal(immutable ? "public,max-age=31536000,immutable" : "no-cache", context.Response.Headers.CacheControl.ToString());
        Assert.Equal("nosniff", context.Response.Headers.XContentTypeOptions.ToString());
    }

    [Theory]
    [InlineData("Development", null, false)]
    [InlineData("Production", null, true)]
    [InlineData("Staging", null, true)]
    [InlineData("Production", "false", false)]
    [InlineData("Development", "true", true)]
    public void FrontendEnabled_EnvironmentAndExplicitSetting_AreRespected(string name, string? setting, bool expected)
    {
        var environment = new Mock<IHostEnvironment>();
        environment.SetupGet(item => item.EnvironmentName).Returns(name);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Frontend:Enabled"] = setting }).Build();
        Assert.Equal(expected, FrontendHostingExtensions.IsFrontendEnabled(configuration, environment.Object));
    }
}
