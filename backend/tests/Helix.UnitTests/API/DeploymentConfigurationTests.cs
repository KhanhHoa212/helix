using Helix.API.Extensions;
using Helix.Infrastructure;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.API;

public class DeploymentConfigurationTests
{
    private static Dictionary<string, string?> ValidSettings() => new()
    {
        ["ConnectionStrings:DefaultConnection"] = "Host=example.invalid;Database=helix;Username=helix;SSL Mode=VerifyFull",
        ["FrontendBaseUrl"] = "https://helix.example.test",
        ["Cors:AllowedOrigins:0"] = "https://helix.example.test"
    };

    private static IHostEnvironment Environment(string name)
    {
        var environment = new Mock<IHostEnvironment>();
        environment.SetupGet(item => item.EnvironmentName).Returns(name);
        return environment.Object;
    }

    [Fact]
    public void ValidateDeployment_ValidProductionConfiguration_DoesNotConnectOrThrow()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(ValidSettings()).Build();
        configuration.ValidateDeploymentConfiguration(Environment(Environments.Production));
    }

    [Fact]
    public void ValidateDeployment_Development_PreservesLocalSetup()
    {
        new ConfigurationBuilder().Build().ValidateDeploymentConfiguration(Environment(Environments.Development));
    }

    [Theory]
    [InlineData("ConnectionStrings:DefaultConnection", "")]
    [InlineData("ConnectionStrings:DefaultConnection", "Host=example.invalid;Database=helix;Username=helix;SSL Mode=Disable")]
    [InlineData("FrontendBaseUrl", "http://helix.example.test")]
    [InlineData("FrontendBaseUrl", "https://localhost")]
    [InlineData("FrontendBaseUrl", "https://helix.example.test/api")]
    [InlineData("FrontendBaseUrl", "https://helix.example.test/?token=private")]
    [InlineData("Cors:AllowedOrigins:0", "*")]
    [InlineData("Cors:AllowedOrigins:0", "http://localhost:5173")]
    [InlineData("Cors:AllowedOrigins:0", "https://another.example.test")]
    public void ValidateDeployment_InvalidProductionSetting_FailsBeforeStartingWorkers(string key, string value)
    {
        var settings = ValidSettings();
        settings[key] = value;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        Assert.Throws<InvalidOperationException>(() => configuration.ValidateDeploymentConfiguration(Environment(Environments.Production)));
    }

    [Fact]
    public void ValidateDeployment_MalformedConnectionString_DoesNotEchoCredentials()
    {
        var settings = ValidSettings();
        settings["ConnectionStrings:DefaultConnection"] = "Password=private-marker;Host=example.invalid;Unsupported=private-marker";
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        var exception = Assert.Throws<InvalidOperationException>(() => configuration.ValidateDeploymentConfiguration(Environment(Environments.Staging)));
        Assert.DoesNotContain("private-marker", exception.ToString());
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("true", true)]
    [InlineData("false", false)]
    public void BackgroundJobs_ExplicitOptOut_PreservesNormalDefault(string? enabled, bool expected)
    {
        var settings = new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = new string('x', 64),
            ["BackgroundJobs:Enabled"] = enabled
        };
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddInfrastructureServices(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), Environment(Environments.Development));
        using var provider = services.BuildServiceProvider();
        var workers = provider.GetServices<IHostedService>()
            .Where(service => service.GetType().Namespace == typeof(ExerciseImportWorker).Namespace).ToArray();
        Type[] enabledWorkers = [typeof(ExerciseImportWorker), typeof(ExerciseTemplateImportWorker), typeof(AssignmentFileDeletionWorker),
            typeof(AttendanceFinalizationWorker), typeof(ScheduledAssignmentWorker), typeof(AttendanceExportWorker), typeof(SubmissionAiFeedbackWorker), typeof(OutboxEmailProcessor),
            typeof(PronunciationScoringWorker), typeof(RefreshTokenCleanupWorker)];
        var expectedTypes = expected ? enabledWorkers : [];
        Assert.Equal(expectedTypes.OrderBy(type => type.FullName), workers.Select(worker => worker.GetType()).OrderBy(type => type.FullName));
    }
}
