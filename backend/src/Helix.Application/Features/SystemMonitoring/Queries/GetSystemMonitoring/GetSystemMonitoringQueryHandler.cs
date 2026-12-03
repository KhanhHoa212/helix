using System.Diagnostics;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SystemMonitoring.Queries.GetSystemMonitoring;

public sealed class GetSystemMonitoringQueryHandler(
    IApplicationDbContext db,
    IBackgroundWorkState workers,
    IServerRuntimeState runtime,
    IDateTimeService clock,
    ILogger<GetSystemMonitoringQueryHandler> logger) : IRequestHandler<GetSystemMonitoringQuery, SystemMonitoringDto>
{
    /// <summary>"Today" and the seven-day window follow the school's calendar day, like every other page.</summary>
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public async Task<SystemMonitoringDto> Handle(GetSystemMonitoringQuery request, CancellationToken cancellationToken)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var localToday = now.ToOffset(VietnamOffset).Date;
        var todayStart = new DateTimeOffset(localToday, VietnamOffset);
        var weekStart = todayStart.AddDays(-6);

        var watch = Stopwatch.StartNew();
        SystemMonitoringSnapshot snapshot;
        try
        {
            snapshot = await db.ReadSystemMonitoringAsync(now, todayStart, weekStart, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            // The page that reports outages must still answer during one: say the database is down instead of failing with 500.
            logger.LogError("System monitoring could not read the database ({ErrorType}).", exception.GetType().Name);
            return Unavailable(now, (int)watch.ElapsedMilliseconds, Server(now));
        }
        watch.Stop();

        var (databaseStatus, databaseReason) = SystemMonitoringPolicy.Database(
            watch.Elapsed, snapshot.DatabaseSizeBytes, runtime.DatabaseSizeLimitBytes,
            snapshot.DatabaseConnections, snapshot.DatabaseConnectionLimit);
        var database = new MonitoringDatabaseDto(
            databaseStatus, (int)watch.ElapsedMilliseconds, databaseReason,
            snapshot.DatabaseSizeBytes, runtime.DatabaseSizeLimitBytes,
            snapshot.DatabaseConnections, snapshot.DatabaseConnectionLimit > 0 ? snapshot.DatabaseConnectionLimit : null);
        var server = Server(now);
        var queues = SystemMonitoringPolicy.Queues(
            snapshot, now, workers.JobsEnabled, workers.CalendarConfigured, runtime.ReadPronunciation());
        var security = new MonitoringSecurityDto(
            SystemMonitoringPolicy.Security(snapshot.SecurityToday), snapshot.SecurityToday, snapshot.SecurityWeek);
        var activeByRole = snapshot.ActiveUsersByRole.ToDictionary(pair => RoleName(pair.Key), pair => pair.Value);
        var people = new MonitoringPeopleDto(
            activeByRole.Values.Sum(), activeByRole, snapshot.LockedAccounts, snapshot.PendingAccounts,
            snapshot.PendingImportBatches, snapshot.OldestPendingImportAt);
        var overall = SystemMonitoringPolicy.Overall(
            queues.Select(q => q.Status).Append(database.Status).Append(server.Status).Append(security.Status));

        return new SystemMonitoringDto(
            now, overall, workers.JobsEnabled, workers.CalendarConfigured, workers.PronunciationEnabled,
            database, server, queues, security, people,
            FillWeek(snapshot.SignInsByDay, DateOnly.FromDateTime(localToday)),
            snapshot.RecentFailures.Select(f => new MonitoringFailureDto(f.Source, f.OccurredAt, f.Kind)).ToList());
    }

    /// <summary>Read from memory, so it still answers while the database is down.</summary>
    private MonitoringServerDto Server(DateTimeOffset now)
    {
        var requests = runtime.ReadRequests(now);
        var (status, reason) = SystemMonitoringPolicy.Server(requests);
        var info = runtime.Info;
        return new MonitoringServerDto(status, reason, info.Version, info.Commit, info.Environment, info.StartedAt, requests);
    }

    private SystemMonitoringDto Unavailable(DateTimeOffset now, int elapsedMs, MonitoringServerDto server)
    {
        var none = new MonitoringSecurityCounts(0, 0, 0, 0);
        return new SystemMonitoringDto(
            now, MonitoringStatus.Critical, workers.JobsEnabled, workers.CalendarConfigured, workers.PronunciationEnabled,
            new MonitoringDatabaseDto(MonitoringStatus.Critical, elapsedMs), server, [],
            new MonitoringSecurityDto(MonitoringStatus.Unknown, none, none),
            new MonitoringPeopleDto(0, new Dictionary<string, int>(), 0, 0, 0, null), [], []);
    }

    /// <summary>Seven days, oldest first, with days nobody signed in written as zero so the chart never skips a day.</summary>
    private static IReadOnlyList<MonitoringSignInDayDto> FillWeek(IReadOnlyList<MonitoringDayCount> days, DateOnly today)
    {
        var byDay = days.ToDictionary(d => d.Day);
        return Enumerable.Range(0, 7)
            .Select(offset => today.AddDays(offset - 6))
            .Select(day => byDay.TryGetValue(day, out var d)
                ? new MonitoringSignInDayDto(day, d.Succeeded, d.Failed)
                : new MonitoringSignInDayDto(day, 0, 0))
            .ToList();
    }

    /// <summary>Roles are stored in snake_case; the API speaks the enum names the frontend already uses.</summary>
    private static string RoleName(string stored) =>
        string.Concat(stored.Split('_', StringSplitOptions.RemoveEmptyEntries)
            .Select(part => char.ToUpperInvariant(part[0]) + part[1..]));
}
