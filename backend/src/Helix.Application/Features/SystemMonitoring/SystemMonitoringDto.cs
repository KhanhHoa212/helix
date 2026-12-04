using Helix.Application.Contracts.Services;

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
    MonitoringServerDto Server,
    IReadOnlyList<MonitoringWorkerDto> Workers,
    MonitoringAiDto Ai,
    IReadOnlyList<MonitoringQueueDto> Queues,
    MonitoringSecurityDto Security,
    MonitoringPeopleDto People,
    IReadOnlyList<MonitoringSignInDayDto> SignIns,
    IReadOnlyList<MonitoringFailureDto> RecentFailures);

/// <summary>
/// The database block. <see cref="Reason"/>: <c>slow</c>, <c>size</c> (close to the plan's size limit) or
/// <c>connections</c> (close to the connections the server accepts). Size and connections are <c>null</c> when
/// the database could not be read.
/// </summary>
public sealed record MonitoringDatabaseDto(
    MonitoringStatus Status,
    int? LatencyMs,
    string? Reason = null,
    long? SizeBytes = null,
    long? SizeLimitBytes = null,
    int? Connections = null,
    int? ConnectionLimit = null);

/// <summary>
/// This API process: which build runs, since when, and how its requests of the last minutes went.
/// <see cref="Reason"/>: <c>errors</c> (5xx answers), <c>slow</c> or <c>rateLimited</c>.
/// </summary>
public sealed record MonitoringServerDto(
    MonitoringStatus Status,
    string? Reason,
    string Version,
    string? Commit,
    string Environment,
    DateTimeOffset StartedAt,
    RequestWindowCounts Requests);

/// <summary>
/// One background worker of this process. <see cref="Reason"/>: <c>stopped</c> (its task ended),
/// <c>silent</c> (no round finished for <see cref="SilentAfterSeconds"/>), <c>failing</c> (rounds keep failing)
/// or <c>workersOff</c> (not run on this server).
/// </summary>
public sealed record MonitoringWorkerDto(
    string Key,
    MonitoringStatus Status,
    string? Reason,
    DateTimeOffset? LastLoopAt,
    int? IntervalSeconds,
    int? SilentAfterSeconds,
    DateTimeOffset? LastFailureAt,
    string? LastFailureType,
    int ConsecutiveFailures,
    string? StoppedWith);

/// <summary>
/// Gemini as seen from this process. <see cref="Reason"/>: <c>down</c>, <c>auth</c>, <c>quota</c>, <c>failing</c>,
/// <c>noCalls</c> (nothing called it since start) or <c>notConfigured</c>.
/// </summary>
public sealed record MonitoringAiDto(MonitoringStatus Status, string? Reason, AiTrafficSnapshot Traffic);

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
    // Accounts not locked now whose wrong passwords in a row were last counted in the past 24 h, and the sum of those attempts.
    int FailingSignInAccounts,
    int FailingSignInAttempts,
    int PendingAccounts,
    int PendingImportBatches,
    DateTimeOffset? OldestPendingImportAt);

public sealed record MonitoringSignInDayDto(DateOnly Day, int Succeeded, int Failed);

public sealed record MonitoringFailureDto(string Source, DateTimeOffset OccurredAt, string Kind);
