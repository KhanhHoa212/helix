namespace Helix.Application.Features.SystemMonitoring;

/// <summary>
/// Every threshold of the admin monitoring page, in one place so the UI only renders and the tests pin one file.
/// The numbers follow how often each worker runs: e-mail is reported stuck after the same 15 minutes the outbox
/// processor logs a backlog warning; scheduled assignments are scanned every 15 seconds, so a draft still
/// unpublished five minutes after its time means the worker is not running.
/// </summary>
public static class SystemMonitoringPolicy
{
    // Measured on the shared Supabase database: ~100 ms warm, ~450 ms when a fresh TLS connection opens first.
    // Below 800 ms is normal; above it the database or the network is genuinely slow.
    public static readonly TimeSpan DatabaseSlow = TimeSpan.FromMilliseconds(800);
    public static readonly TimeSpan DatabaseCritical = TimeSpan.FromMilliseconds(2000);

    public static readonly TimeSpan EmailStuck = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan AiSlow = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan AiStuck = TimeSpan.FromMinutes(30);
    public const int AiFailedCritical = 5;
    public static readonly TimeSpan ExportSlow = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan CatalogSlow = TimeSpan.FromMinutes(15);
    public const int CatalogFailedCritical = 3;
    public static readonly TimeSpan ScheduledCritical = TimeSpan.FromMinutes(30);
    public const int FileCleanupOverdueCritical = 20;
    public const int SessionBacklogWarning = 1000;
    public const int SessionBacklogCritical = 10000;
    public const int LoginFailedWarning = 10;

    public static MonitoringStatus Database(TimeSpan latency) =>
        latency > DatabaseCritical ? MonitoringStatus.Critical
        : latency > DatabaseSlow ? MonitoringStatus.Warning
        : MonitoringStatus.Healthy;

    public static IReadOnlyList<MonitoringQueueDto> Queues(
        SystemMonitoringSnapshot s, DateTimeOffset now, bool jobsEnabled, bool calendarConfigured)
    {
        var queues = new List<MonitoringQueueDto>
        {
            Email(s, now, jobsEnabled),
            AiFeedback(s.AiFeedback, now, jobsEnabled),
            ScheduledAssignments(s.ScheduledAssignments, now, jobsEnabled),
            AttendanceExport(s.AttendanceExport, now, jobsEnabled),
            CatalogImport(s.CatalogImport, now),
        };
        if (calendarConfigured) queues.Add(Calendar(s));
        queues.Add(FileCleanup(s.FileCleanup, now, jobsEnabled));
        queues.Add(SessionCleanup(s.SessionCleanupBacklog, jobsEnabled));
        return queues;
    }

    public static MonitoringQueueDto Email(SystemMonitoringSnapshot s, DateTimeOffset now, bool jobsEnabled)
    {
        var q = s.Email;
        var age = Age(q.OldestWaitingAt, now);
        var (status, reason) = !jobsEnabled ? Off()
            : age > EmailStuck ? (MonitoringStatus.Critical, "stuck")
            : q.Failed24h > 0 ? (MonitoringStatus.Warning, "failed")
            : Healthy();
        var attention = age > EmailStuck ? q.Waiting : q.Failed24h;
        return Queue("email", status, reason, q, attention, age, s.EmailLastFailureKind, s.EmailLastFailureAt);
    }

    public static MonitoringQueueDto AiFeedback(MonitoringQueueCounts q, DateTimeOffset now, bool jobsEnabled)
    {
        var age = Age(q.OldestWaitingAt, now);
        var (status, reason) = !jobsEnabled ? Off()
            : age > AiStuck ? (MonitoringStatus.Critical, "stuck")
            : q.Failed24h >= AiFailedCritical ? (MonitoringStatus.Critical, "failed")
            : q.Stalled > 0 ? (MonitoringStatus.Warning, "stalled")
            : age > AiSlow ? (MonitoringStatus.Warning, "slow")
            : q.Failed24h > 0 ? (MonitoringStatus.Warning, "failed")
            : Healthy();
        return Queue("aiFeedback", status, reason, q, Math.Max(q.Stalled, q.Failed24h), age);
    }

    public static MonitoringQueueDto ScheduledAssignments(MonitoringQueueCounts q, DateTimeOffset now, bool jobsEnabled)
    {
        var age = Age(q.OldestWaitingAt, now);
        var (status, reason) = !jobsEnabled ? Off()
            : q.Waiting > 0 && age > ScheduledCritical ? (MonitoringStatus.Critical, "overdue")
            : q.Waiting > 0 ? (MonitoringStatus.Warning, "overdue")
            : Healthy();
        return Queue("scheduledAssignments", status, reason, q, q.Waiting, age);
    }

    public static MonitoringQueueDto AttendanceExport(MonitoringQueueCounts q, DateTimeOffset now, bool jobsEnabled)
    {
        var age = Age(q.OldestWaitingAt, now);
        var (status, reason) = !jobsEnabled ? Off()
            : q.Stalled > 0 ? (MonitoringStatus.Critical, "stalled")
            : age > ExportSlow ? (MonitoringStatus.Warning, "slow")
            : q.Failed24h > 0 ? (MonitoringStatus.Warning, "failed")
            : Healthy();
        return Queue("attendanceExport", status, reason, q, Math.Max(q.Stalled, q.Failed24h), age);
    }

    /// <summary>Question-bank imports run with the request that started them, so they never depend on the worker switch.</summary>
    public static MonitoringQueueDto CatalogImport(MonitoringQueueCounts q, DateTimeOffset now)
    {
        var age = Age(q.OldestWaitingAt, now);
        var (status, reason) =
            q.Failed24h >= CatalogFailedCritical ? (MonitoringStatus.Critical, "failed")
            : age > CatalogSlow ? (MonitoringStatus.Warning, "slow")
            : q.Failed24h > 0 ? (MonitoringStatus.Warning, "failed")
            : Healthy();
        return Queue("catalogImport", status, reason, q, q.Failed24h, age);
    }

    /// <summary>The calendar worker follows its own configuration, not <c>BackgroundJobs:Enabled</c>.</summary>
    public static MonitoringQueueDto Calendar(SystemMonitoringSnapshot s)
    {
        var (status, reason) =
            s.CalendarOverdue > 0 ? (MonitoringStatus.Critical, "overdue")
            : s.CalendarNeedsReconnect > 0 ? (MonitoringStatus.Warning, "needsReconnect")
            : s.CalendarErrored > 0 ? (MonitoringStatus.Warning, "failed")
            : Healthy();
        var attention = s.CalendarOverdue + s.CalendarNeedsReconnect + s.CalendarErrored;
        return new MonitoringQueueDto("googleCalendar", status, reason, s.CalendarConnections, s.CalendarErrored, 0,
            attention, null, null, null);
    }

    public static MonitoringQueueDto FileCleanup(MonitoringQueueCounts q, DateTimeOffset now, bool jobsEnabled)
    {
        var (status, reason) = !jobsEnabled ? Off()
            : q.Stalled >= FileCleanupOverdueCritical ? (MonitoringStatus.Critical, "overdue")
            : q.Stalled > 0 ? (MonitoringStatus.Warning, "overdue")
            : q.Failed24h > 0 ? (MonitoringStatus.Warning, "failed")
            : Healthy();
        return Queue("fileCleanup", status, reason, q, Math.Max(q.Stalled, q.Failed24h), Age(q.OldestWaitingAt, now));
    }

    public static MonitoringQueueDto SessionCleanup(int backlog, bool jobsEnabled)
    {
        var (status, reason) = !jobsEnabled ? Off()
            : backlog > SessionBacklogCritical ? (MonitoringStatus.Critical, "backlog")
            : backlog > SessionBacklogWarning ? (MonitoringStatus.Warning, "backlog")
            : Healthy();
        return new MonitoringQueueDto("sessionCleanup", status, reason, backlog, 0, 0, backlog, null, null, null);
    }

    /// <summary>Judged on today: a reused refresh token means a stolen session, so one is already critical.</summary>
    public static MonitoringStatus Security(MonitoringSecurityCounts today) =>
        today.TokenReuse > 0 ? MonitoringStatus.Critical
        : today.AccountLocked > 0 || today.LoginFailed >= LoginFailedWarning ? MonitoringStatus.Warning
        : MonitoringStatus.Healthy;

    /// <summary>The worst block wins; a worker that is off is not a fault, and an unknown block cannot hide a known one.</summary>
    public static MonitoringStatus Overall(IEnumerable<MonitoringStatus> statuses)
    {
        var known = statuses.Where(s => s is not (MonitoringStatus.Off or MonitoringStatus.Unknown)).ToList();
        if (known.Contains(MonitoringStatus.Critical)) return MonitoringStatus.Critical;
        if (known.Contains(MonitoringStatus.Warning)) return MonitoringStatus.Warning;
        return known.Count > 0 ? MonitoringStatus.Healthy : MonitoringStatus.Unknown;
    }

    private static TimeSpan? Age(DateTimeOffset? since, DateTimeOffset now) =>
        since is { } at ? (now - at < TimeSpan.Zero ? TimeSpan.Zero : now - at) : null;

    private static (MonitoringStatus, string?) Off() => (MonitoringStatus.Off, "workersOff");

    private static (MonitoringStatus, string?) Healthy() => (MonitoringStatus.Healthy, null);

    private static MonitoringQueueDto Queue(
        string key, MonitoringStatus status, string? reason, MonitoringQueueCounts q, int attention, TimeSpan? age,
        string? lastFailureKind = null, DateTimeOffset? lastFailureAt = null) =>
        new(key, status, reason, q.Waiting, q.Failed24h, q.Completed24h, attention,
            age is { } a ? (long)a.TotalSeconds : null, lastFailureKind, lastFailureAt);
}
