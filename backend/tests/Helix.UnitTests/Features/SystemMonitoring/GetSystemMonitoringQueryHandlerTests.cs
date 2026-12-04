using System.Reflection;
using Helix.API.Controllers;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.SystemMonitoring;
using Helix.Application.Features.SystemMonitoring.Queries.GetSystemMonitoring;
using Helix.Shared.Constants;
using Helix.UnitTests.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using static Helix.UnitTests.Features.SystemMonitoring.SystemMonitoringTestData;

namespace Helix.UnitTests.Features.SystemMonitoring;

public class GetSystemMonitoringQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _db = new();

    private GetSystemMonitoringQueryHandler Handler(
        FakeWorkers? workers = null, FakeRuntime? runtime = null, FakeWorkerHealth? health = null, FakeAiTraffic? ai = null) =>
        new(_db.Object, workers ?? new FakeWorkers(), runtime ?? new FakeRuntime(), health ?? new FakeWorkerHealth(),
            ai ?? new FakeAiTraffic(), new FrozenClock(), NullLogger<GetSystemMonitoringQueryHandler>.Instance);

    private void Returns(SystemMonitoringSnapshot snapshot) =>
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(snapshot);

    [Fact]
    public async Task Handle_ReadsTodayAndTheWeekOnTheVietnamCalendar()
    {
        DateTimeOffset todayStart = default, weekStart = default;
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .Callback<DateTimeOffset, DateTimeOffset, DateTimeOffset, CancellationToken>((_, today, week, _) =>
            {
                todayStart = today;
                weekStart = week;
            })
            .ReturnsAsync(Snapshot());

        await Handler().Handle(new GetSystemMonitoringQuery(), default);

        // FrozenClock is 2026-09-17 00:00 UTC = 07:00 in Vietnam, so "today" began at 2026-09-16 17:00 UTC.
        Assert.Equal(new DateTimeOffset(2026, 9, 16, 17, 0, 0, TimeSpan.Zero), todayStart.ToUniversalTime());
        Assert.Equal(todayStart.AddDays(-6), weekStart);
    }

    [Fact]
    public async Task Handle_FillsSevenDaysOldestFirstWithMissingDaysAsZero()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Snapshot(signIns: [new MonitoringDayCount(new DateOnly(2026, 9, 15), 12, 3)]));

        var result = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal(7, result.SignIns.Count);
        Assert.Equal(new DateOnly(2026, 9, 11), result.SignIns[0].Day);
        Assert.Equal(new DateOnly(2026, 9, 17), result.SignIns[^1].Day);
        Assert.Equal((12, 3), (result.SignIns[4].Succeeded, result.SignIns[4].Failed));
        Assert.All(result.SignIns.Where(d => d.Day != new DateOnly(2026, 9, 15)), d => Assert.Equal(0, d.Succeeded + d.Failed));
    }

    [Fact]
    public async Task Handle_TurnsStoredRolesIntoEnumNamesAndSumsActiveUsers()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Snapshot(activeByRole: new Dictionary<string, int>
            {
                ["student"] = 13,
                ["hope_school_representative"] = 1,
            }));

        var result = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal(14, result.People.ActiveUsers);
        Assert.Equal(13, result.People.ActiveByRole["Student"]);
        Assert.Equal(1, result.People.ActiveByRole["HopeSchoolRepresentative"]);
    }

    [Fact]
    public async Task Handle_PassesWrongPasswordCountsToPeople()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Snapshot(failingAccounts: 2, failingAttempts: 5));

        var result = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal(2, result.People.FailingSignInAccounts);
        Assert.Equal(5, result.People.FailingSignInAttempts);
    }

    [Fact]
    public async Task Handle_OverallFollowsTheWorstBlock()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Snapshot(today: new MonitoringSecurityCounts(0, 0, 1, 0)));

        var result = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal(MonitoringStatus.Critical, result.Security.Status);
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
    }

    [Fact]
    public async Task Handle_WhenTheDatabaseFails_AnswersCriticalInsteadOfThrowing()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("connection refused"));

        var result = await Handler(new FakeWorkers(jobs: false)).Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal(MonitoringStatus.Critical, result.Database.Status);
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
        Assert.Equal(MonitoringStatus.Unknown, result.Security.Status);
        Assert.Empty(result.Queues);
        Assert.False(result.WorkersEnabled);
    }

    [Fact]
    public async Task Handle_WhenTheRequestIsCancelled_LetsTheCancellationThrough()
    {
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new OperationCanceledException());

        await Assert.ThrowsAsync<OperationCanceledException>(() =>
            Handler().Handle(new GetSystemMonitoringQuery(), cancelled.Token));
    }

    [Fact]
    public void Dto_CarriesNoAddressBodyTokenOrRawError()
    {
        // The page shows counts, times and classified codes only: SMTP errors can contain e-mail addresses and the
        // e-mail body holds activation links.
        var names = new[]
            {
                typeof(SystemMonitoringDto), typeof(MonitoringQueueDto), typeof(MonitoringPeopleDto),
                typeof(MonitoringFailureDto), typeof(MonitoringSecurityDto), typeof(MonitoringDatabaseDto),
                typeof(MonitoringServerDto), typeof(RequestWindowCounts), typeof(RouteErrorCount),
                typeof(MonitoringWorkerDto), typeof(MonitoringAiDto), typeof(AiTrafficSnapshot), typeof(AiModelCount),
            }
            .SelectMany(type => type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            .Select(property => property.Name.ToLowerInvariant())
            .ToList();

        Assert.DoesNotContain(names, name =>
            name.Contains("email") || name.Contains("body") || name.Contains("token") || name.Contains("lasterror"));
    }

    [Fact]
    public async Task Handle_ReportsTheRunningBuildAndItsRecentRequests()
    {
        Returns(Snapshot());

        var result = await Handler(runtime: new FakeRuntime(Requests(total: 120, errors: 1, slow: 4, limited: 2)))
            .Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal("1.0.0", result.Server.Version);
        Assert.Equal("9484b18c3797597d5e23bfd1f94bf07e7c96e144", result.Server.Commit);
        Assert.Equal("Production", result.Server.Environment);
        Assert.Equal(Now.AddHours(-3), result.Server.StartedAt);
        Assert.Equal((120, 1, 4, 2), (result.Server.Requests.Total, result.Server.Requests.ServerErrors,
            result.Server.Requests.Slow, result.Server.Requests.RateLimited));
        Assert.Equal(MonitoringStatus.Healthy, result.Server.Status);
    }

    [Fact]
    public async Task Handle_ServerErrorsRaiseTheOverallStatus()
    {
        Returns(Snapshot());

        var result = await Handler(runtime: new FakeRuntime(Requests(total: 40, errors: 25)))
            .Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal((MonitoringStatus.Critical, "errors"), (result.Server.Status, result.Server.Reason));
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
    }

    [Fact]
    public async Task Handle_ReportsDatabaseSizeAndConnectionsAgainstTheirLimits()
    {
        Returns(Snapshot(databaseSizeBytes: 460L * 1024 * 1024, connections: 20, connectionLimit: 57));

        var result = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal(460L * 1024 * 1024, result.Database.SizeBytes);
        Assert.Equal(500L * 1024 * 1024, result.Database.SizeLimitBytes);
        Assert.Equal((20, 57), (result.Database.Connections, result.Database.ConnectionLimit));
        Assert.Equal((MonitoringStatus.Critical, "size"), (result.Database.Status, result.Database.Reason));
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
    }

    [Fact]
    public async Task Handle_WithoutASizeLimit_JudgesTheDatabaseOnSpeedAndConnectionsOnly()
    {
        Returns(Snapshot(databaseSizeBytes: 20L * 1024 * 1024 * 1024));

        var result = await Handler(runtime: new FakeRuntime(sizeLimitBytes: null)).Handle(new GetSystemMonitoringQuery(), default);

        Assert.Null(result.Database.SizeLimitBytes);
        Assert.Equal(MonitoringStatus.Healthy, result.Database.Status);
        Assert.Null(result.Database.Reason);
    }

    [Fact]
    public async Task Handle_AddsThePronunciationQueueOnlyWhenScoringRuns()
    {
        Returns(Snapshot());

        var on = await Handler(runtime: new FakeRuntime(pronunciation: new PronunciationQueueState(4, ServicePaused: true)))
            .Handle(new GetSystemMonitoringQuery(), default);
        var off = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        var queue = Assert.Single(on.Queues, q => q.Key == "pronunciation");
        Assert.Equal((4, MonitoringStatus.Warning, "paused"), (queue.Waiting, queue.Status, queue.Reason));
        Assert.DoesNotContain(off.Queues, q => q.Key == "pronunciation");
    }

    [Fact]
    public async Task Handle_WhenTheDatabaseFails_StillReportsTheServer()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("connection refused"));

        var result = await Handler(runtime: new FakeRuntime(Requests(total: 30, errors: 6)))
            .Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal("1.0.0", result.Server.Version);
        Assert.Equal(6, result.Server.Requests.ServerErrors);
        Assert.Null(result.Database.SizeBytes);
    }

    [Fact]
    public async Task Handle_AStoppedWorkerIsAnIncidentEvenWithEmptyQueues()
    {
        Returns(Snapshot());
        var stopped = FakeWorkerHealth.Alive("email") with { Running = false, StoppedWith = "NpgsqlException" };

        var result = await Handler(health: new FakeWorkerHealth(stopped, FakeWorkerHealth.Alive("aiFeedback")))
            .Handle(new GetSystemMonitoringQuery(), default);

        var email = Assert.Single(result.Workers, w => w.Key == "email");
        Assert.Equal((MonitoringStatus.Critical, "stopped", "NpgsqlException"), (email.Status, email.Reason, email.StoppedWith));
        Assert.Equal(MonitoringStatus.Healthy, Assert.Single(result.Workers, w => w.Key == "aiFeedback").Status);
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
    }

    [Fact]
    public async Task Handle_LeavesTheCalendarWorkerOutWhereCalendarIsNotConfigured()
    {
        Returns(Snapshot());
        var health = new FakeWorkerHealth(FakeWorkerHealth.Alive("email"), FakeWorkerHealth.Alive("googleCalendar"));

        var result = await Handler(new FakeWorkers(calendar: false), health: health).Handle(new GetSystemMonitoringQuery(), default);

        Assert.DoesNotContain(result.Workers, w => w.Key == "googleCalendar");
        Assert.Contains(result.Workers, w => w.Key == "email");
    }

    [Fact]
    public async Task Handle_ReportsGeminiAndARefusedKeyRaisesTheOverallStatus()
    {
        Returns(Snapshot());
        var traffic = Ai(calls: 4, failures: 4, lastKind: "auth", consecutive: 4, lastFailure: Now.AddMinutes(-1));

        var result = await Handler(ai: new FakeAiTraffic(snapshot: traffic)).Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal((MonitoringStatus.Critical, "auth"), (result.Ai.Status, result.Ai.Reason));
        Assert.Equal(4, result.Ai.Traffic.Failures);
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
    }

    [Fact]
    public async Task Handle_GeminiThatWasNeverCalled_DoesNotChangeTheOverallStatus()
    {
        Returns(Snapshot());

        var result = await Handler().Handle(new GetSystemMonitoringQuery(), default);

        Assert.Equal((MonitoringStatus.Unknown, "noCalls"), (result.Ai.Status, result.Ai.Reason));
        Assert.Equal(MonitoringStatus.Healthy, result.Overall);
    }

    [Fact]
    public async Task Handle_WhenTheDatabaseFails_StillReportsWorkersAndGemini()
    {
        _db.Setup(d => d.ReadSystemMonitoringAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("connection refused"));

        var result = await Handler(health: new FakeWorkerHealth(FakeWorkerHealth.Alive("email")),
                ai: new FakeAiTraffic(snapshot: Ai(calls: 2, lastSuccess: Now)))
            .Handle(new GetSystemMonitoringQuery(), default);

        Assert.Single(result.Workers);
        Assert.Equal(2, result.Ai.Traffic.Calls);
    }

    [Fact]
    public void Controller_IsAdministratorsOnly()
    {
        var attribute = typeof(SystemMonitoringController).GetCustomAttribute<AuthorizeAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(Policies.AdminOnly, attribute.Policy);
    }
}
