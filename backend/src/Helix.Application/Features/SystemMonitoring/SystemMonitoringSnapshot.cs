namespace Helix.Application.Features.SystemMonitoring;

/// <summary>Counts for one background queue, read in the same round trip as the rest of the snapshot.</summary>
/// <param name="Waiting">Jobs not finished yet (queued, processing, or due and not done).</param>
/// <param name="OldestWaitingAt">When the oldest unfinished job was created or became due.</param>
/// <param name="Failed24h">Jobs that gave up in the last 24 hours.</param>
/// <param name="Completed24h">Jobs that finished in the last 24 hours (0 where the table records no finish time).</param>
/// <param name="Stalled">Jobs a worker claimed but has held far longer than its lease.</param>
public sealed record MonitoringQueueCounts(
    int Waiting,
    DateTimeOffset? OldestWaitingAt,
    int Failed24h,
    int Completed24h,
    int Stalled);

/// <summary>Security events from the audit trail in one window.</summary>
public sealed record MonitoringSecurityCounts(int LoginFailed, int AccountLocked, int TokenReuse, int PasswordReset);

/// <summary>Sign-ins on one Vietnam calendar day.</summary>
public sealed record MonitoringDayCount(DateOnly Day, int Succeeded, int Failed);

/// <summary>
/// One recent job failure. <paramref name="Kind"/> is a short code classified in SQL
/// (never the raw error text, which can carry e-mail addresses).
/// </summary>
public sealed record MonitoringFailure(string Source, DateTimeOffset OccurredAt, string Kind);

/// <summary>
/// Everything the admin monitoring page shows, read from the database in a single statement.
/// Only counts, timestamps and classified codes: no e-mail body, address, token or raw error.
/// </summary>
public sealed record SystemMonitoringSnapshot(
    MonitoringQueueCounts Email,
    string? EmailLastFailureKind,
    DateTimeOffset? EmailLastFailureAt,
    MonitoringQueueCounts AiFeedback,
    MonitoringQueueCounts AttendanceExport,
    MonitoringQueueCounts CatalogImport,
    MonitoringQueueCounts ScheduledAssignments,
    MonitoringQueueCounts FileCleanup,
    int SessionCleanupBacklog,
    int CalendarConnections,
    int CalendarNeedsReconnect,
    int CalendarErrored,
    int CalendarOverdue,
    MonitoringSecurityCounts SecurityToday,
    MonitoringSecurityCounts SecurityWeek,
    int LockedAccounts,
    // Accounts not locked now whose wrong passwords in a row were last counted in the past 24 h, and the sum of those attempts.
    int FailingSignInAccounts,
    int FailingSignInAttempts,
    int PendingAccounts,
    int PendingImportBatches,
    DateTimeOffset? OldestPendingImportAt,
    IReadOnlyDictionary<string, int> ActiveUsersByRole,
    IReadOnlyList<MonitoringDayCount> SignInsByDay,
    IReadOnlyList<MonitoringFailure> RecentFailures,
    long DatabaseSizeBytes,
    int DatabaseConnections,
    int DatabaseConnectionLimit);
