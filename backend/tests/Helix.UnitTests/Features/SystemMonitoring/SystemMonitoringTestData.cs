using Helix.Application.Contracts.Services;
using Helix.Application.Features.SystemMonitoring;

namespace Helix.UnitTests.Features.SystemMonitoring;

internal static class SystemMonitoringTestData
{
    public static readonly DateTimeOffset Now = new(2026, 9, 17, 0, 0, 0, TimeSpan.Zero);

    public static readonly MonitoringQueueCounts Idle = new(0, null, 0, 0, 0);

    public static MonitoringQueueCounts Waiting(TimeSpan oldest, int count = 1, int failed = 0, int stalled = 0) =>
        new(count, Now - oldest, failed, 0, stalled);

    public static SystemMonitoringSnapshot Snapshot(
        MonitoringQueueCounts? email = null,
        MonitoringQueueCounts? ai = null,
        MonitoringQueueCounts? export = null,
        MonitoringQueueCounts? catalog = null,
        MonitoringQueueCounts? scheduled = null,
        MonitoringQueueCounts? files = null,
        int sessionBacklog = 0,
        int calendarReconnect = 0,
        int calendarOverdue = 0,
        MonitoringSecurityCounts? today = null,
        IReadOnlyDictionary<string, int>? activeByRole = null,
        IReadOnlyList<MonitoringDayCount>? signIns = null,
        long databaseSizeBytes = 50L * 1024 * 1024,
        int connections = 12,
        int connectionLimit = 57) =>
        new(
            email ?? Idle, null, null,
            ai ?? Idle,
            export ?? Idle,
            catalog ?? Idle,
            scheduled ?? Idle,
            files ?? Idle,
            sessionBacklog,
            CalendarConnections: 3,
            CalendarNeedsReconnect: calendarReconnect,
            CalendarErrored: 0,
            CalendarOverdue: calendarOverdue,
            SecurityToday: today ?? new MonitoringSecurityCounts(0, 0, 0, 0),
            SecurityWeek: new MonitoringSecurityCounts(6, 0, 2, 0),
            LockedAccounts: 0,
            PendingAccounts: 6,
            PendingImportBatches: 0,
            OldestPendingImportAt: null,
            ActiveUsersByRole: activeByRole ?? new Dictionary<string, int>(),
            SignInsByDay: signIns ?? [],
            RecentFailures: [],
            DatabaseSizeBytes: databaseSizeBytes,
            DatabaseConnections: connections,
            DatabaseConnectionLimit: connectionLimit);

    public static RequestWindowCounts Requests(int total = 0, int errors = 0, int slow = 0, int limited = 0) =>
        new(15, total, errors, slow, limited, errors, errors > 0 ? Now : null, []);
}

internal sealed class FakeWorkers(bool jobs = true, bool calendar = true, bool pronunciation = true) : IBackgroundWorkState
{
    public bool JobsEnabled { get; } = jobs;
    public bool CalendarConfigured { get; } = calendar;
    public bool PronunciationEnabled { get; } = pronunciation;
}

internal sealed class FakeRuntime(
    RequestWindowCounts? requests = null,
    PronunciationQueueState? pronunciation = null,
    long? sizeLimitBytes = 500L * 1024 * 1024) : IServerRuntimeState
{
    public ServerRuntimeInfo Info { get; } =
        new("1.0.0", "9484b18c3797597d5e23bfd1f94bf07e7c96e144", "Production", SystemMonitoringTestData.Now.AddHours(-3));

    public RequestWindowCounts ReadRequests(DateTimeOffset now) => requests ?? SystemMonitoringTestData.Requests();

    public PronunciationQueueState? ReadPronunciation() => pronunciation;

    public long? DatabaseSizeLimitBytes { get; } = sizeLimitBytes;
}
