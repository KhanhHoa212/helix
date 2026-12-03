using Helix.Application.Features.RoleMonitoring;
using Helix.Application.Features.SystemMonitoring;

namespace Helix.UnitTests.Features.RoleMonitoring;

public class RoleMonitoringPolicyTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 4, 5, 0, 0, TimeSpan.Zero);

    private static RoleMonitoringCounts Counts(
        string key, int waiting = 0, int attention = 0, int failed = 0, int done = 0, int stuck = 0, DateTimeOffset? at = null) =>
        new(key, waiting, attention, failed, done, stuck, at);

    private static RoleMonitoringItemDto Item(
        RoleMonitoringCounts counts, RoleMonitoringScope scope = RoleMonitoringScope.Mentor, bool jobs = true, bool calendar = true) =>
        RoleMonitoringPolicy.Item(scope, counts, Now, jobs, calendar);

    [Fact]
    public void Keys_GiveEachRoleItsOwnFunctions()
    {
        Assert.Equal(
            ["attendance", "grading", "aiFeedback", "scheduledAssignments", "attendanceExports", "googleCalendar"],
            RoleMonitoringPolicy.Keys(RoleMonitoringScope.Mentor));
        Assert.Contains("importReviews", RoleMonitoringPolicy.Keys(RoleMonitoringScope.Coordinator));
        Assert.Contains("questionBank", RoleMonitoringPolicy.Keys(RoleMonitoringScope.Coordinator));
        Assert.Equal(["assignments", "grading", "aiFeedback", "absences", "googleCalendar"],
            RoleMonitoringPolicy.Keys(RoleMonitoringScope.Student));
        Assert.Equal(["studentLists", "attendanceRisk", "missedWork"], RoleMonitoringPolicy.Keys(RoleMonitoringScope.HopeSchool));
    }

    [Fact]
    public void Attendance_SessionsTheMentorNeverMarked_NeedAttention()
    {
        var item = Item(Counts("attendance", waiting: 2, attention: 1, done: 5));

        Assert.Equal((MonitoringStatus.Warning, "notTaken"), (item.Status, item.Reason));
        Assert.Equal((2, 1, 5), (item.Waiting, item.Attention, item.Done));
    }

    [Fact]
    public void Attendance_SessionsLeftOpen_CountOnlyWhereTheFinalizationWorkerRuns()
    {
        var counts = Counts("attendance", failed: 2);

        Assert.Equal((MonitoringStatus.Warning, "notFinalized"), (Item(counts).Status, Item(counts).Reason));
        Assert.Equal((MonitoringStatus.Healthy, (string?)null), (Item(counts, jobs: false).Status, Item(counts, jobs: false).Reason));
    }

    [Fact]
    public void Grading_WorkWaitingOverThreeDays_WarnsTheMentorButNeverTheStudent()
    {
        var counts = Counts("grading", waiting: 4, attention: 1);

        Assert.Equal((MonitoringStatus.Warning, "gradingLate"), (Item(counts).Status, Item(counts).Reason));
        Assert.Equal(MonitoringStatus.Healthy, Item(counts, RoleMonitoringScope.Student).Status);
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("grading", waiting: 4)).Status);
    }

    [Theory]
    [InlineData(0, 0, 0, null, "Healthy", null)]
    [InlineData(0, 0, 1, null, "Critical", "stuck")]
    [InlineData(1, 0, 0, null, "Warning", "failed")]
    [InlineData(0, 2, 0, 1, "Healthy", null)]
    [InlineData(0, 2, 0, 3, "Warning", "reviewLate")]
    public void AiFeedback_ForAMentor(int failed, int review, int stuck, int? reviewWaitingDays, string status, string? reason)
    {
        var at = reviewWaitingDays is int days ? Now.AddDays(-days) : (DateTimeOffset?)null;

        var item = Item(Counts("aiFeedback", attention: review, failed: failed, stuck: stuck, at: at));

        Assert.Equal((Enum.Parse<MonitoringStatus>(status), reason), (item.Status, item.Reason));
    }

    [Fact]
    public void AiFeedback_ACoordinatorWatchesEveryClass_SoOneFailureIsNotYetAWarning()
    {
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("aiFeedback", failed: 2), RoleMonitoringScope.Coordinator).Status);
        Assert.Equal(MonitoringStatus.Warning, Item(Counts("aiFeedback", failed: 3), RoleMonitoringScope.Coordinator).Status);
    }

    [Fact]
    public void AiFeedback_ForAStudent_OnlyAFailureMatters()
    {
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("aiFeedback", waiting: 2, stuck: 1), RoleMonitoringScope.Student).Status);
        Assert.Equal((MonitoringStatus.Warning, "failed"),
            (Item(Counts("aiFeedback", failed: 1), RoleMonitoringScope.Student).Status,
             Item(Counts("aiFeedback", failed: 1), RoleMonitoringScope.Student).Reason));
    }

    [Theory]
    [InlineData("aiFeedback")]
    [InlineData("scheduledAssignments")]
    [InlineData("attendanceExports")]
    public void WorkerFunctions_ReadOff_WhereTheWorkersDoNotRun(string key)
    {
        var item = Item(Counts(key, waiting: 5, failed: 2, stuck: 1), jobs: false);

        Assert.Equal((MonitoringStatus.Off, "workersOff"), (item.Status, item.Reason));
        Assert.Equal(5, item.Waiting);
    }

    [Fact]
    public void ScheduledAssignments_AFailedOrLatePublish_IsCritical()
    {
        Assert.Equal("scheduleFailed", Item(Counts("scheduledAssignments", attention: 1, failed: 1)).Reason);
        Assert.Equal((MonitoringStatus.Critical, "overdue"),
            (Item(Counts("scheduledAssignments", attention: 1)).Status, Item(Counts("scheduledAssignments", attention: 1)).Reason));
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("scheduledAssignments", waiting: 3, done: 2)).Status);
    }

    [Fact]
    public void AttendanceExports_AStuckExportIsCritical_AFailedOneAWarning()
    {
        Assert.Equal(MonitoringStatus.Critical, Item(Counts("attendanceExports", stuck: 1, failed: 1)).Status);
        Assert.Equal((MonitoringStatus.Warning, "failed"),
            (Item(Counts("attendanceExports", failed: 1)).Status, Item(Counts("attendanceExports", failed: 1)).Reason));
    }

    [Theory]
    [InlineData(false, 1, 0, 0, 0, "Off", "notConfigured")]
    [InlineData(true, 0, 0, 0, 0, "Off", "notConnected")]
    [InlineData(true, 0, 1, 0, 0, "Critical", "reconnect")]
    [InlineData(true, 1, 0, 1, 0, "Warning", "syncError")]
    [InlineData(true, 1, 0, 0, 1, "Warning", "syncLate")]
    [InlineData(true, 1, 0, 0, 0, "Healthy", null)]
    public void GoogleCalendar(bool configured, int connected, int reconnect, int error, int late, string status, string? reason)
    {
        var item = Item(Counts("googleCalendar", attention: reconnect, failed: error, done: connected, stuck: late), calendar: configured);

        Assert.Equal((Enum.Parse<MonitoringStatus>(status), reason), (item.Status, item.Reason));
    }

    [Fact]
    public void ImportReviews_ListsWaitingTwoDaysWarn_AWeekIsCritical()
    {
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("importReviews", waiting: 2, at: Now.AddDays(-1))).Status);
        Assert.Equal(MonitoringStatus.Warning,
            Item(Counts("importReviews", waiting: 2, attention: 1, at: Now.AddDays(-3))).Status);
        Assert.Equal(MonitoringStatus.Critical,
            Item(Counts("importReviews", waiting: 2, attention: 2, at: Now.AddDays(-8))).Status);
    }

    [Fact]
    public void StudentLists_ARejectedListComesBeforeASlowReview()
    {
        Assert.Equal("rejected", Item(Counts("studentLists", attention: 1, failed: 1)).Reason);
        Assert.Equal("waitingLong", Item(Counts("studentLists", attention: 1)).Reason);
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("studentLists", waiting: 1, done: 3)).Status);
    }

    [Fact]
    public void QuestionBank_StuckThenFailedThenWaitingForReview()
    {
        Assert.Equal("stuck", Item(Counts("questionBank", attention: 1, failed: 1, stuck: 1)).Reason);
        Assert.Equal("failed", Item(Counts("questionBank", attention: 1, failed: 1)).Reason);
        Assert.Equal("review", Item(Counts("questionBank", attention: 1)).Reason);
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("questionBank", waiting: 2, done: 4)).Status);
    }

    [Fact]
    public void Assignments_OverdueWorkThatCanStillBeSent_ComesFirst()
    {
        Assert.Equal("overdue", Item(Counts("assignments", attention: 1, failed: 1), RoleMonitoringScope.Student).Reason);
        Assert.Equal("missed", Item(Counts("assignments", failed: 1), RoleMonitoringScope.Student).Reason);
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("assignments", waiting: 3), RoleMonitoringScope.Student).Status);
    }

    [Theory]
    [InlineData("absences")]
    [InlineData("attendanceRisk")]
    public void Absences_OverTheLimitIsCritical_AtTheLimitAWarning(string key)
    {
        Assert.Equal((MonitoringStatus.Critical, "overLimit"),
            (Item(Counts(key, attention: 1, failed: 1)).Status, Item(Counts(key, attention: 1, failed: 1)).Reason));
        Assert.Equal((MonitoringStatus.Warning, "atLimit"), (Item(Counts(key, attention: 1)).Status, Item(Counts(key, attention: 1)).Reason));
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts(key, waiting: 4)).Status);
    }

    [Fact]
    public void MissedWork_StudentsWithThreeOrMoreMissed_NeedAttention()
    {
        Assert.Equal((MonitoringStatus.Warning, "manyMissed"),
            (Item(Counts("missedWork", waiting: 5, attention: 1)).Status, Item(Counts("missedWork", waiting: 5, attention: 1)).Reason));
        Assert.Equal(MonitoringStatus.Healthy, Item(Counts("missedWork", waiting: 2)).Status);
    }

    [Fact]
    public void UnknownKey_IsUnknownRatherThanHealthy() =>
        Assert.Equal(MonitoringStatus.Unknown, Item(Counts("somethingNew")).Status);

    [Fact]
    public void Overall_IsTheWorstRealFinding()
    {
        Assert.Equal(MonitoringStatus.Critical,
            RoleMonitoringPolicy.Overall([MonitoringStatus.Healthy, MonitoringStatus.Critical, MonitoringStatus.Warning]));
        Assert.Equal(MonitoringStatus.Healthy, RoleMonitoringPolicy.Overall([MonitoringStatus.Healthy, MonitoringStatus.Off]));
        Assert.Equal(MonitoringStatus.Unknown, RoleMonitoringPolicy.Overall([MonitoringStatus.Off, MonitoringStatus.Off]));
    }
}
