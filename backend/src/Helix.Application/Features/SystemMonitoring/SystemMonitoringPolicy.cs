using Helix.Application.Contracts.Services;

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

    // Database plan limits: warn with room left to act (clean up or upgrade), alarm when writes are about to stop.
    public const double CapacityWarning = 0.70;
    public const double CapacityCritical = 0.90;

    // API requests over the last 15 minutes (counted in memory by the request middleware).
    public const int ServerErrorsWarning = 3;
    public const int ServerErrorsCritical = 20;
    /// <summary>Below this many requests a share means little: two slow calls out of three is not a slow server.</summary>
    public const int RequestSampleMinimum = 20;
    public const int ErrorRateMinimumErrors = 5;
    public const double ErrorRateCritical = 0.10;
    public const double SlowShareWarning = 0.30;
    public const int RateLimitedWarning = 30;

    // Workers: a round can take minutes when a batch is large, so silence only counts after three missed rounds
    // and never before 15 minutes. Three failed rounds in a row means the worker runs but cannot do its job.
    public const int WorkerSilentRounds = 3;
    public static readonly TimeSpan WorkerSilentMinimum = TimeSpan.FromMinutes(15);
    public const int WorkerFailingRounds = 3;

    // Gemini over the last hour: five failures in a row is an outage; a refused key stays critical until a call succeeds.
    public const int AiDownConsecutive = 5;
    public const int AiFailuresWarning = 3;

    // Pronunciation scoring keeps up to 200 recordings in memory (PronunciationScoringQueue); past that, new ones are dropped.
    public const int PronunciationBusyWarning = 50;
    public const int PronunciationNearlyFull = 150;

    public static MonitoringStatus Database(TimeSpan latency) =>
        latency > DatabaseCritical ? MonitoringStatus.Critical
        : latency > DatabaseSlow ? MonitoringStatus.Warning
        : MonitoringStatus.Healthy;

    /// <summary>Latency, size against the plan's limit and connections against what the server accepts: the worst one wins.</summary>
    public static (MonitoringStatus Status, string? Reason) Database(
        TimeSpan latency, long sizeBytes, long? sizeLimitBytes, int connections, int connectionLimit) =>
        Worst(
            (Database(latency), "slow"),
            (Capacity(sizeBytes, sizeLimitBytes), "size"),
            (Capacity(connections, connectionLimit > 0 ? connectionLimit : null), "connections"));

    public static MonitoringStatus Capacity(long used, long? limit)
    {
        if (limit is not { } max || max <= 0) return MonitoringStatus.Healthy;
        var share = (double)used / max;
        return share >= CapacityCritical ? MonitoringStatus.Critical
            : share >= CapacityWarning ? MonitoringStatus.Warning
            : MonitoringStatus.Healthy;
    }

    /// <summary>
    /// Judged on the last 15 minutes. A few 5xx answers already deserve a look; many, or a tenth of all traffic,
    /// is an incident. Slow answers and refused requests only warn: they hurt, but the system still works.
    /// </summary>
    public static (MonitoringStatus Status, string? Reason) Server(RequestWindowCounts r)
    {
        var enough = r.Total >= RequestSampleMinimum;
        if (r.ServerErrors >= ServerErrorsCritical
            || (enough && r.ServerErrors >= ErrorRateMinimumErrors && r.ServerErrors >= r.Total * ErrorRateCritical))
            return (MonitoringStatus.Critical, "errors");
        if (r.ServerErrors >= ServerErrorsWarning) return (MonitoringStatus.Warning, "errors");
        if (enough && r.Slow >= r.Total * SlowShareWarning) return (MonitoringStatus.Warning, "slow");
        if (r.RateLimited >= RateLimitedWarning) return (MonitoringStatus.Warning, "rateLimited");
        return Healthy();
    }

    /// <summary>How long a worker may stay quiet before the page calls it silent; <c>null</c> for one that only wakes for work.</summary>
    public static TimeSpan? SilentAfter(TimeSpan? interval) =>
        interval is { } every
            ? every * WorkerSilentRounds > WorkerSilentMinimum ? every * WorkerSilentRounds : WorkerSilentMinimum
            : null;

    /// <summary>
    /// A worker whose task ended does nothing until the server restarts, and one that stopped finishing rounds
    /// is stuck inside one: both are incidents even when its queue looks empty.
    /// </summary>
    public static MonitoringWorkerDto Worker(WorkerHealthState w, DateTimeOffset now, DateTimeOffset startedAt)
    {
        var silentAfter = SilentAfter(w.LoopInterval);
        var quietFor = now - (w.LastLoopAt ?? startedAt);
        var (status, reason) = !w.Registered ? Off()
            : !w.Running ? (MonitoringStatus.Critical, "stopped")
            : silentAfter is { } limit && quietFor > limit ? (MonitoringStatus.Critical, "silent")
            : w.ConsecutiveFailures >= WorkerFailingRounds ? (MonitoringStatus.Warning, "failing")
            : Healthy();
        return new MonitoringWorkerDto(
            w.Key, status, reason, w.LastLoopAt,
            w.LoopInterval is { } interval ? (int)interval.TotalSeconds : null,
            silentAfter is { } silent ? (int)silent.TotalSeconds : null,
            w.LastFailureAt, w.LastFailureType, w.ConsecutiveFailures, w.StoppedWith);
    }

    /// <summary>
    /// Judged on the calls of the last hour. Nothing called since the server started is not a fault: the page says so
    /// instead of guessing.
    /// </summary>
    public static (MonitoringStatus Status, string? Reason) Ai(bool configured, AiTrafficSnapshot t)
    {
        if (!configured) return (MonitoringStatus.Off, "notConfigured");
        if (t.CallsSinceStart == 0) return (MonitoringStatus.Unknown, "noCalls");
        if (t.ConsecutiveFailures >= AiDownConsecutive) return (MonitoringStatus.Critical, "down");
        if (t.LastFailureKind == "auth" && t.LastFailureAt > (t.LastSuccessAt ?? DateTimeOffset.MinValue))
            return (MonitoringStatus.Critical, "auth");
        if (t.QuotaLimited > 0) return (MonitoringStatus.Warning, "quota");
        if (t.Failures >= AiFailuresWarning) return (MonitoringStatus.Warning, "failing");
        return Healthy();
    }

    /// <summary>
    /// A paused service only warns: AI Speaking keeps working, its reports just come without acoustic scores.
    /// A nearly full queue is critical because the next recordings are dropped.
    /// </summary>
    public static MonitoringQueueDto Pronunciation(PronunciationQueueState p)
    {
        var (status, reason) =
            p.Waiting >= PronunciationNearlyFull ? (MonitoringStatus.Critical, "busy")
            : p.ServicePaused ? (MonitoringStatus.Warning, "paused")
            : p.Waiting >= PronunciationBusyWarning ? (MonitoringStatus.Warning, "busy")
            : Healthy();
        var attention = status == MonitoringStatus.Healthy ? 0 : Math.Max(p.Waiting, p.ServicePaused ? 1 : 0);
        return new MonitoringQueueDto("pronunciation", status, reason, p.Waiting, 0, 0, attention, null, null, null);
    }

    public static IReadOnlyList<MonitoringQueueDto> Queues(
        SystemMonitoringSnapshot s, DateTimeOffset now, bool jobsEnabled, bool calendarConfigured,
        PronunciationQueueState? pronunciation = null)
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
        if (pronunciation is not null) queues.Add(Pronunciation(pronunciation));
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

    /// <summary>Most severe first; on a tie the earlier candidate keeps its reason.</summary>
    private static (MonitoringStatus, string?) Worst(params (MonitoringStatus Status, string Reason)[] candidates)
    {
        var worst = candidates
            .Where(c => c.Status is MonitoringStatus.Critical or MonitoringStatus.Warning)
            .OrderByDescending(c => c.Status == MonitoringStatus.Critical)
            .FirstOrDefault();
        return worst.Reason is null ? Healthy() : (worst.Status, worst.Reason);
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
