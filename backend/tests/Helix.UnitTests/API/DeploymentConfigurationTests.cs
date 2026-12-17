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

    [Theory]
    [InlineData("smtp.gmail.com", "false", true)]
    [InlineData("smtp.gmail.com", "true", false)]
    [InlineData("smtp.gmail.com", null, false)]
    [InlineData("localhost", "false", false)]
    [InlineData("127.0.0.1", "false", false)]
    public void ValidateDeployment_PlainTextSmtpToARemoteHost_StopsStartup(string host, string? enableSsl, bool throws)
    {
        // MAIL-01: credentials and account links must not cross a network unencrypted.
        var settings = ValidSettings();
        settings["Smtp:Host"] = host;
        if (enableSsl is not null) settings["Smtp:EnableSsl"] = enableSsl;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();

        var error = Record.Exception(
            () => configuration.ValidateDeploymentConfiguration(Environment(Environments.Production)));

        if (throws) Assert.Contains("Smtp__EnableSsl", Assert.IsType<InvalidOperationException>(error).Message);
        else Assert.Null(error);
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
        // Pronunciation scoring follows PronunciationService:Enabled instead (see the test below).
        var workers = provider.GetServices<IHostedService>()
            .Where(service => service.GetType().Namespace == typeof(AssignmentFileDeletionWorker).Namespace
                && service is not PronunciationScoringWorker
                // The self-study bank cache warmer is a read-side helper, not a job: it runs whatever the job switch says.
                && service.GetType().Name != "SelfStudyBankWarmer").ToArray();
        Type[] enabledWorkers = [typeof(AssignmentFileDeletionWorker),
            typeof(AttendanceFinalizationWorker), typeof(ScheduledAssignmentWorker), typeof(AttendanceExportWorker), typeof(SubmissionAiFeedbackWorker), typeof(OutboxEmailProcessor),
            typeof(RefreshTokenCleanupWorker), typeof(AssistantConversationRetentionWorker), typeof(AuditLogArchiveWorker), typeof(ExerciseTopicTaggingWorker)];
        var expectedTypes = expected ? enabledWorkers : [];
        Assert.Equal(expectedTypes.OrderBy(type => type.FullName), workers.Select(worker => worker.GetType()).OrderBy(type => type.FullName));
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public void Calendar_worker_respects_both_feature_and_global_background_job_switches(bool enabled, bool backgroundJobs)
    {
        var settings = new Dictionary<string,string?>
        {
            ["Jwt:Secret"] = new string('x', 64), ["BackgroundJobs:Enabled"] = backgroundJobs.ToString(),
            ["GoogleCalendar:Enabled"] = enabled.ToString(), ["Google:ClientId"] = "test-client",
            ["Google:ClientSecret"] = "test-secret", ["GoogleCalendar:RedirectUri"] = "http://localhost:5250/api/google-calendar/callback",
            ["FrontendBaseUrl"] = "http://localhost:5173"
        };
        var services = new ServiceCollection(); services.AddLogging();
        services.AddInfrastructureServices(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), Environment(Environments.Development));
        using var provider = services.BuildServiceProvider();
        Assert.Equal(enabled && backgroundJobs ? 1 : 0, provider.GetServices<IHostedService>().Count(worker => worker is GoogleCalendarWorker));
    }
    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, false, false)]
    [InlineData(false, false, true)]
    public void Calendar_worker_explicit_switch_does_not_enable_unrelated_jobs(bool backgroundJobs, bool calendarWorker, bool featureEnabled)
    {
        var settings = new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = new string('x', 64), ["BackgroundJobs:Enabled"] = backgroundJobs.ToString(),
            ["GoogleCalendar:Enabled"] = featureEnabled.ToString(), ["GoogleCalendar:WorkerEnabled"] = calendarWorker.ToString(),
            ["Google:ClientId"] = "test-client", ["Google:ClientSecret"] = "test-secret",
            ["GoogleCalendar:RedirectUri"] = "http://localhost:5250/api/google-calendar/callback"
        };
        var services = new ServiceCollection(); services.AddLogging();
        services.AddInfrastructureServices(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), Environment(Environments.Development));
        using var provider = services.BuildServiceProvider();
        var workers = provider.GetServices<IHostedService>().ToArray();
        Assert.Equal(featureEnabled && calendarWorker, workers.Any(worker => worker is GoogleCalendarWorker));
        // Pronunciation scoring runs whatever BackgroundJobs says (students wait for it), and so does the AI usage writer
        // (part of the API, like the scoring queue), so neither is one of the switched jobs.
        if (!backgroundJobs) Assert.All(workers.Where(worker => worker.GetType().Assembly == typeof(GoogleCalendarWorker).Assembly
                && worker is not PronunciationScoringWorker
                // The self-study bank cache warmer is a read-side helper, not a job: it runs whatever the job switch says.
                && worker.GetType().Name != "SelfStudyBankWarmer"
                && worker is not Helix.Infrastructure.Services.AiUsage.AiUsageWriter),
            worker => Assert.IsType<GoogleCalendarWorker>(worker));
    }

    [Theory]
    [InlineData(null, "false", true)]    // Development turns background jobs off: AI Speaking must still be scored
    [InlineData("true", "false", true)]
    [InlineData("false", null, false)]   // scoring explicitly off
    [InlineData("false", "true", false)]
    public void PronunciationScoring_FollowsItsOwnSwitch_NotBackgroundJobs(
        string? pronunciationEnabled, string? backgroundJobs, bool expectWorker)
    {
        var settings = new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = new string('x', 64),
            ["PronunciationService:Enabled"] = pronunciationEnabled,
            ["BackgroundJobs:Enabled"] = backgroundJobs
        };
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddInfrastructureServices(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), Environment(Environments.Development));
        using var provider = services.BuildServiceProvider();

        var queue = provider.GetRequiredService<Helix.Application.Contracts.Services.IPronunciationScoringQueue>();
        var hasWorker = provider.GetServices<IHostedService>().Any(service => service is PronunciationScoringWorker);

        Assert.Equal(expectWorker, hasWorker);
        Assert.Equal(expectWorker, queue is PronunciationScoringQueue);
    }

    [Theory]
    [InlineData("Production", null, false, true)]   // real host, worker on, no SMTP: refuse to start
    [InlineData("Production", "false", false, false)] // isolated host without workers may boot
    [InlineData("Production", null, true, false)]    // configured SMTP
    [InlineData("Development", null, false, false)]  // local work stays convenient
    public void Smtp_IsRequiredOnRealHostsThatSendEmail(string environment, string? backgroundJobs, bool smtpConfigured, bool throws)
    {
        var settings = new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = "a-real-looking-secret-" + new string('k', 48),
            ["Jwt:ExpiryInMinutes"] = "15",
            ["BackgroundJobs:Enabled"] = backgroundJobs,
        };
        if (smtpConfigured)
        {
            settings["Smtp:Host"] = "smtp.example.test";
            settings["Smtp:Username"] = "mailer";
            settings["Smtp:Password"] = "not-a-real-password";
        }
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        var services = new ServiceCollection();
        services.AddLogging();

        var exception = Record.Exception(() => services.AddInfrastructureServices(configuration, Environment(environment)));

        if (throws)
            Assert.Contains("SMTP is not configured", Assert.IsType<InvalidOperationException>(exception).Message);
        else
            Assert.True(exception is null || !exception.Message.Contains("SMTP"), exception?.Message);
    }
}
