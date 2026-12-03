namespace Helix.Application.Features.SystemMonitoring;

/// <summary>Severity shared by every block. <see cref="Off"/>: the worker does not run on this server, which is not a fault.</summary>
public enum MonitoringStatus
{
    Healthy,
    Warning,
    Critical,
    Off,
    Unknown,
}

public sealed record SystemMonitoringDto(
    DateTimeOffset CheckedAt,
    MonitoringStatus Overall,
    bool WorkersEnabled,
    bool CalendarConfigured,
    bool PronunciationEnabled,
    MonitoringDatabaseDto Database,
    IReadOnlyList<MonitoringQueueDto> Queues,
    MonitoringSecurityDto Security,
    MonitoringPeopleDto People,
    IReadOnlyList<MonitoringSignInDayDto> SignIns,
    IReadOnlyList<MonitoringFailureDto> RecentFailures);

public sealed record MonitoringDatabaseDto(MonitoringStatus Status, int? LatencyMs);

/// <summary>
/// One background queue. <see cref="Reason"/> is a code the UI turns into a sentence
/// (<c>stuck</c>, <c>slow</c>, <c>stalled</c>, <c>failed</c>, <c>overdue</c>, <c>needsReconnect</c>, <c>backlog</c>, <c>workersOff</c>).
/// </summary>
public sealed record MonitoringQueueDto(
    string Key,
    MonitoringStatus Status,
    string? Reason,
    int Waiting,
    int Failed24h,
    int Completed24h,
    int Attention,
    long? OldestWaitingSeconds,
    string? LastFailureKind,
    DateTimeOffset? LastFailureAt);

public sealed record MonitoringSecurityDto(
    MonitoringStatus Status,
    MonitoringSecurityCounts Today,
    MonitoringSecurityCounts Week);

public sealed record MonitoringPeopleDto(
    int ActiveUsers,
    IReadOnlyDictionary<string, int> ActiveByRole,
    int LockedAccounts,
    int PendingAccounts,
    int PendingImportBatches,
    DateTimeOffset? OldestPendingImportAt);

public sealed record MonitoringSignInDayDto(DateOnly Day, int Succeeded, int Failed);

public sealed record MonitoringFailureDto(string Source, DateTimeOffset OccurredAt, string Kind);
