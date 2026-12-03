using Helix.Application.Contracts.Services;
using Helix.Application.Features.SystemMonitoring;
using static Helix.UnitTests.Features.SystemMonitoring.SystemMonitoringTestData;

namespace Helix.UnitTests.Features.SystemMonitoring;

public class SystemMonitoringPolicyTests
{
    [Theory]
    [InlineData(100, MonitoringStatus.Healthy)]
    [InlineData(800, MonitoringStatus.Healthy)]
    [InlineData(801, MonitoringStatus.Warning)]
    [InlineData(2000, MonitoringStatus.Warning)]
    [InlineData(2001, MonitoringStatus.Critical)]
    public void Database_UsesTheMeasuredLatencyLimits(int milliseconds, MonitoringStatus expected) =>
        Assert.Equal(expected, SystemMonitoringPolicy.Database(TimeSpan.FromMilliseconds(milliseconds)));

    [Fact]
    public void Email_StuckPastFifteenMinutes_IsCriticalAndCountsTheWaitingEmails()
    {
        var queue = SystemMonitoringPolicy.Email(Snapshot(email: Waiting(TimeSpan.FromMinutes(16), count: 4)), Now, jobsEnabled: true);

        Assert.Equal(MonitoringStatus.Critical, queue.Status);
        Assert.Equal("stuck", queue.Reason);
        Assert.Equal(4, queue.Attention);
        Assert.Equal(16 * 60, queue.OldestWaitingSeconds);
    }

    [Fact]
    public void Email_FailureWithinADayButNothingStuck_NeedsAttention()
    {
        var queue = SystemMonitoringPolicy.Email(Snapshot(email: new MonitoringQueueCounts(0, null, 2, 10, 0)), Now, true);

        Assert.Equal(MonitoringStatus.Warning, queue.Status);
        Assert.Equal("failed", queue.Reason);
        Assert.Equal(2, queue.Attention);
    }

    [Fact]
    public void Email_ExactlyAtTheLimit_IsStillHealthy()
    {
        var queue = SystemMonitoringPolicy.Email(Snapshot(email: Waiting(TimeSpan.FromMinutes(15))), Now, true);

        Assert.Equal(MonitoringStatus.Healthy, queue.Status);
        Assert.Null(queue.Reason);
    }

    [Theory]
    [InlineData(5, 0, MonitoringStatus.Healthy, null)]
    [InlineData(11, 0, MonitoringStatus.Warning, "slow")]
    [InlineData(31, 0, MonitoringStatus.Critical, "stuck")]
    [InlineData(1, 1, MonitoringStatus.Warning, "failed")]
    [InlineData(1, 5, MonitoringStatus.Critical, "failed")]
    public void AiFeedback_FollowsWaitAndFailureLimits(int minutes, int failed, MonitoringStatus status, string? reason)
    {
        var queue = SystemMonitoringPolicy.AiFeedback(Waiting(TimeSpan.FromMinutes(minutes), failed: failed), Now, true);

        Assert.Equal(status, queue.Status);
        Assert.Equal(reason, queue.Reason);
    }

    [Fact]
    public void AttendanceExport_HeldPastItsLease_IsCritical()
    {
        var queue = SystemMonitoringPolicy.AttendanceExport(Waiting(TimeSpan.FromMinutes(1), stalled: 1), Now, true);

        Assert.Equal(MonitoringStatus.Critical, queue.Status);
        Assert.Equal("stalled", queue.Reason);
    }

    [Fact]
    public void ScheduledAssignments_OverdueDraft_WarnsThenBecomesCriticalAfterHalfAnHour()
    {
        var late = SystemMonitoringPolicy.ScheduledAssignments(Waiting(TimeSpan.FromMinutes(6)), Now, true);
        var veryLate = SystemMonitoringPolicy.ScheduledAssignments(Waiting(TimeSpan.FromMinutes(45)), Now, true);

        Assert.Equal((MonitoringStatus.Warning, "overdue"), (late.Status, late.Reason));
        Assert.Equal((MonitoringStatus.Critical, "overdue"), (veryLate.Status, veryLate.Reason));
    }

    [Fact]
    public void WorkersOff_DependentQueuesReportOffNotFaults_ButCatalogAndCalendarStillJudge()
    {
        var snapshot = Snapshot(
            email: Waiting(TimeSpan.FromDays(2), count: 9),
            catalog: Waiting(TimeSpan.FromDays(6)),
            calendarReconnect: 1);

        var queues = SystemMonitoringPolicy.Queues(snapshot, Now, jobsEnabled: false, calendarConfigured: true);

        var email = queues.Single(q => q.Key == "email");
        Assert.Equal(MonitoringStatus.Off, email.Status);
        Assert.Equal("workersOff", email.Reason);
        Assert.Equal(9, email.Waiting);
        Assert.Equal(MonitoringStatus.Warning, queues.Single(q => q.Key == "catalogImport").Status);
        Assert.Equal("needsReconnect", queues.Single(q => q.Key == "googleCalendar").Reason);
        Assert.All(
            queues.Where(q => q.Key is "aiFeedback" or "scheduledAssignments" or "attendanceExport" or "fileCleanup" or "sessionCleanup"),
            q => Assert.Equal(MonitoringStatus.Off, q.Status));
    }

    [Fact]
    public void Queues_WithoutCalendarConfigured_LeavesTheCalendarRowOut()
    {
        var queues = SystemMonitoringPolicy.Queues(Snapshot(), Now, true, calendarConfigured: false);

        Assert.DoesNotContain(queues, q => q.Key == "googleCalendar");
        Assert.Equal(7, queues.Count);
    }

    [Theory]
    [InlineData(1000, MonitoringStatus.Healthy)]
    [InlineData(1001, MonitoringStatus.Warning)]
    [InlineData(10001, MonitoringStatus.Critical)]
    public void SessionCleanup_BacklogLimits(int backlog, MonitoringStatus expected) =>
        Assert.Equal(expected, SystemMonitoringPolicy.SessionCleanup(backlog, true).Status);

    [Fact]
    public void Security_OneReusedTokenToday_IsCritical()
    {
        Assert.Equal(MonitoringStatus.Critical, SystemMonitoringPolicy.Security(new(0, 0, 1, 0)));
        Assert.Equal(MonitoringStatus.Warning, SystemMonitoringPolicy.Security(new(10, 0, 0, 0)));
        Assert.Equal(MonitoringStatus.Warning, SystemMonitoringPolicy.Security(new(0, 1, 0, 0)));
        Assert.Equal(MonitoringStatus.Healthy, SystemMonitoringPolicy.Security(new(9, 0, 0, 3)));
    }

    [Fact]
    public void Overall_WorstKnownBlockWins_AndOffNeverCounts()
    {
        Assert.Equal(MonitoringStatus.Critical, SystemMonitoringPolicy.Overall(
            [MonitoringStatus.Healthy, MonitoringStatus.Warning, MonitoringStatus.Critical]));
        Assert.Equal(MonitoringStatus.Healthy, SystemMonitoringPolicy.Overall(
            [MonitoringStatus.Off, MonitoringStatus.Healthy, MonitoringStatus.Unknown]));
        Assert.Equal(MonitoringStatus.Unknown, SystemMonitoringPolicy.Overall(
            [MonitoringStatus.Off, MonitoringStatus.Unknown]));
    }

    private const long Mb = 1024L * 1024;

    [Theory]
    [InlineData(340, MonitoringStatus.Healthy)]
    [InlineData(350, MonitoringStatus.Warning)]
    [InlineData(449, MonitoringStatus.Warning)]
    [InlineData(450, MonitoringStatus.Critical)]
    public void Database_SizeIsJudgedAgainstThePlanLimit(int sizeMb, MonitoringStatus expected)
    {
        var (status, reason) = SystemMonitoringPolicy.Database(TimeSpan.FromMilliseconds(100), sizeMb * Mb, 500 * Mb, 5, 57);

        Assert.Equal(expected, status);
        Assert.Equal(expected == MonitoringStatus.Healthy ? null : "size", reason);
    }

    [Theory]
    [InlineData(39, MonitoringStatus.Healthy)]
    [InlineData(40, MonitoringStatus.Warning)]
    [InlineData(52, MonitoringStatus.Critical)]
    public void Database_ConnectionsAreJudgedAgainstWhatTheServerAccepts(int connections, MonitoringStatus expected)
    {
        var (status, reason) = SystemMonitoringPolicy.Database(TimeSpan.FromMilliseconds(100), 50 * Mb, 500 * Mb, connections, 57);

        Assert.Equal(expected, status);
        Assert.Equal(expected == MonitoringStatus.Healthy ? null : "connections", reason);
    }

    [Fact]
    public void Database_TheMostSevereProblemGivesTheReason()
    {
        // Slow (warning) but nearly out of connections (critical): the connections are what the admin must fix first.
        var (status, reason) = SystemMonitoringPolicy.Database(TimeSpan.FromMilliseconds(900), 50 * Mb, 500 * Mb, 55, 57);

        Assert.Equal((MonitoringStatus.Critical, "connections"), (status, reason));
    }

    [Fact]
    public void Database_WithoutLimits_OnlyLatencyCounts()
    {
        Assert.Equal((MonitoringStatus.Healthy, (string?)null),
            SystemMonitoringPolicy.Database(TimeSpan.FromMilliseconds(100), 9000 * Mb, null, 500, 0));
        Assert.Equal((MonitoringStatus.Warning, "slow"),
            SystemMonitoringPolicy.Database(TimeSpan.FromMilliseconds(900), 9000 * Mb, null, 500, 0));
    }

    [Theory]
    [InlineData(0, 0, 0, 0, MonitoringStatus.Healthy, null)]
    [InlineData(10, 2, 0, 0, MonitoringStatus.Healthy, null)]
    [InlineData(500, 3, 0, 0, MonitoringStatus.Warning, "errors")]
    [InlineData(500, 19, 0, 0, MonitoringStatus.Warning, "errors")]
    [InlineData(500, 20, 0, 0, MonitoringStatus.Critical, "errors")]
    [InlineData(40, 5, 0, 0, MonitoringStatus.Critical, "errors")]
    [InlineData(10, 5, 0, 0, MonitoringStatus.Warning, "errors")]
    [InlineData(100, 0, 30, 0, MonitoringStatus.Warning, "slow")]
    [InlineData(100, 0, 29, 0, MonitoringStatus.Healthy, null)]
    [InlineData(10, 0, 9, 0, MonitoringStatus.Healthy, null)]
    [InlineData(100, 0, 0, 30, MonitoringStatus.Warning, "rateLimited")]
    [InlineData(100, 0, 0, 29, MonitoringStatus.Healthy, null)]
    public void Server_JudgesTheLastFifteenMinutes(
        int total, int errors, int slow, int limited, MonitoringStatus expected, string? reason)
    {
        var (status, why) = SystemMonitoringPolicy.Server(Requests(total, errors, slow, limited));

        Assert.Equal(expected, status);
        Assert.Equal(reason, why);
    }

    [Fact]
    public void Server_ErrorsOutrankSlownessAndRefusals()
    {
        Assert.Equal((MonitoringStatus.Warning, "errors"),
            SystemMonitoringPolicy.Server(Requests(total: 100, errors: 3, slow: 80, limited: 90)));
    }

    [Theory]
    [InlineData(0, false, MonitoringStatus.Healthy, null)]
    [InlineData(49, false, MonitoringStatus.Healthy, null)]
    [InlineData(50, false, MonitoringStatus.Warning, "busy")]
    [InlineData(3, true, MonitoringStatus.Warning, "paused")]
    [InlineData(150, false, MonitoringStatus.Critical, "busy")]
    [InlineData(160, true, MonitoringStatus.Critical, "busy")]
    public void Pronunciation_PausedOnlyWarnsButANearlyFullQueueIsCritical(
        int waiting, bool paused, MonitoringStatus expected, string? reason)
    {
        var queue = SystemMonitoringPolicy.Pronunciation(new PronunciationQueueState(waiting, paused));

        Assert.Equal("pronunciation", queue.Key);
        Assert.Equal(waiting, queue.Waiting);
        Assert.Equal(expected, queue.Status);
        Assert.Equal(reason, queue.Reason);
    }

    [Fact]
    public void Queues_ListsPronunciationOnlyWhenItRuns()
    {
        Assert.DoesNotContain(SystemMonitoringPolicy.Queues(Snapshot(), Now, true, true), q => q.Key == "pronunciation");
        Assert.Contains(SystemMonitoringPolicy.Queues(Snapshot(), Now, true, true, new PronunciationQueueState(0, false)),
            q => q.Key == "pronunciation");
    }
}
