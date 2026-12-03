using Helix.Application.Features.SystemMonitoring;

namespace Helix.Application.Features.RoleMonitoring;

/// <summary>
/// Turns the counts of one function into a status and the reason behind it. Pure, so every threshold has a test.
/// Functions run by the background workers read <see cref="MonitoringStatus.Off"/> on a server that does not run
/// them: their numbers would only say that nobody processes them there.
/// </summary>
public static class RoleMonitoringPolicy
{
    public const int AiFailuresWarning = 3;
    public static readonly TimeSpan ReviewLate = TimeSpan.FromDays(2);
    public static readonly TimeSpan ImportReviewCritical = TimeSpan.FromDays(7);

    /// <summary>How many Vietnam days the trend covers, today included.</summary>
    public const int TrendDays = 14;

    /// <summary>The daily trends each role sees, in the order the page offers them. Students have none.</summary>
    public static IReadOnlyList<string> Flows(RoleMonitoringScope scope) => scope switch
    {
        RoleMonitoringScope.Coordinator or RoleMonitoringScope.Mentor => ["grading", "attendance"],
        RoleMonitoringScope.HopeSchool => ["attendance", "submissions"],
        _ => [],
    };

    /// <summary>The functions each role sees, in the order the page lists them.</summary>
    public static IReadOnlyList<string> Keys(RoleMonitoringScope scope) => scope switch
    {
        RoleMonitoringScope.Coordinator =>
        [
            "importReviews", "questionBank", "attendance", "grading", "aiFeedback", "scheduledAssignments",
            "attendanceExports", "googleCalendar",
        ],
        RoleMonitoringScope.Mentor =>
            ["attendance", "grading", "aiFeedback", "scheduledAssignments", "attendanceExports", "googleCalendar"],
        RoleMonitoringScope.Student => ["assignments", "grading", "aiFeedback", "absences", "googleCalendar"],
        RoleMonitoringScope.HopeSchool => ["studentLists", "attendanceRisk", "missedWork"],
        _ => [],
    };

    public static RoleMonitoringItemDto Item(
        RoleMonitoringScope scope, RoleMonitoringCounts c, DateTimeOffset now, bool jobsEnabled, bool calendarConfigured)
    {
        var (status, reason) = c.Key switch
        {
            "attendance" => Attendance(c, jobsEnabled),
            "grading" => scope == RoleMonitoringScope.Student
                ? (MonitoringStatus.Healthy, null)
                : c.Attention > 0 ? (MonitoringStatus.Warning, "gradingLate") : (MonitoringStatus.Healthy, null),
            "aiFeedback" => AiFeedback(scope, c, now, jobsEnabled),
            "scheduledAssignments" => !jobsEnabled ? Off
                : c.Failed > 0 ? (MonitoringStatus.Critical, "scheduleFailed")
                : c.Attention > 0 ? (MonitoringStatus.Critical, "overdue")
                : (MonitoringStatus.Healthy, null),
            "attendanceExports" => !jobsEnabled ? Off
                : c.Stuck > 0 ? (MonitoringStatus.Critical, "stuck")
                : c.Failed > 0 ? (MonitoringStatus.Warning, "failed")
                : (MonitoringStatus.Healthy, null),
            "googleCalendar" => Calendar(c, calendarConfigured),
            "importReviews" => c.At is { } oldest && c.Waiting > 0 && now - oldest >= ImportReviewCritical
                ? (MonitoringStatus.Critical, "waitingLong")
                : c.Attention > 0 ? (MonitoringStatus.Warning, "waitingLong") : (MonitoringStatus.Healthy, null),
            "studentLists" => c.Failed > 0 ? (MonitoringStatus.Warning, "rejected")
                : c.Attention > 0 ? (MonitoringStatus.Warning, "waitingLong")
                : (MonitoringStatus.Healthy, null),
            "questionBank" => c.Stuck > 0 ? (MonitoringStatus.Warning, "stuck")
                : c.Failed > 0 ? (MonitoringStatus.Warning, "failed")
                : c.Attention > 0 ? (MonitoringStatus.Warning, "review")
                : (MonitoringStatus.Healthy, null),
            "assignments" => c.Attention > 0 ? (MonitoringStatus.Warning, "overdue")
                : c.Failed > 0 ? (MonitoringStatus.Warning, "missed")
                : (MonitoringStatus.Healthy, null),
            "absences" or "attendanceRisk" => c.Failed > 0 ? (MonitoringStatus.Critical, "overLimit")
                : c.Attention > 0 ? (MonitoringStatus.Warning, "atLimit")
                : (MonitoringStatus.Healthy, null),
            "missedWork" => c.Attention > 0 ? (MonitoringStatus.Warning, "manyMissed") : (MonitoringStatus.Healthy, null),
            _ => (MonitoringStatus.Unknown, null),
        };
        return new RoleMonitoringItemDto(c.Key, status, reason, c.Waiting, c.Attention, c.Failed, c.Done, c.Stuck, c.At);
    }

    /// <summary>The worst status that is a real finding; Off and Unknown never raise the page.</summary>
    public static MonitoringStatus Overall(IEnumerable<MonitoringStatus> statuses)
    {
        var all = statuses.ToList();
        if (all.Contains(MonitoringStatus.Critical)) return MonitoringStatus.Critical;
        if (all.Contains(MonitoringStatus.Warning)) return MonitoringStatus.Warning;
        return all.Contains(MonitoringStatus.Healthy) ? MonitoringStatus.Healthy : MonitoringStatus.Unknown;
    }

    private static (MonitoringStatus, string?) Off => (MonitoringStatus.Off, "workersOff");

    private static (MonitoringStatus, string?) Attendance(RoleMonitoringCounts c, bool jobsEnabled)
    {
        if (c.Attention > 0) return (MonitoringStatus.Warning, "notTaken");
        // Closing ended sessions is the finalization worker's job: on a server without it the lag is expected.
        if (jobsEnabled && c.Failed > 0) return (MonitoringStatus.Warning, "notFinalized");
        return (MonitoringStatus.Healthy, null);
    }

    private static (MonitoringStatus, string?) AiFeedback(
        RoleMonitoringScope scope, RoleMonitoringCounts c, DateTimeOffset now, bool jobsEnabled)
    {
        if (!jobsEnabled) return Off;
        if (scope == RoleMonitoringScope.Student)
            return c.Failed > 0 ? (MonitoringStatus.Warning, "failed") : (MonitoringStatus.Healthy, null);
        if (c.Stuck > 0) return (MonitoringStatus.Critical, "stuck");
        var failedLimit = scope == RoleMonitoringScope.Mentor ? 1 : AiFailuresWarning;
        if (c.Failed >= failedLimit) return (MonitoringStatus.Warning, "failed");
        if (c.Attention > 0 && c.At is { } oldest && now - oldest >= ReviewLate) return (MonitoringStatus.Warning, "reviewLate");
        return (MonitoringStatus.Healthy, null);
    }

    private static (MonitoringStatus, string?) Calendar(RoleMonitoringCounts c, bool configured)
    {
        if (!configured) return (MonitoringStatus.Off, "notConfigured");
        if (c.Done == 0 && c.Attention == 0) return (MonitoringStatus.Off, "notConnected");
        if (c.Attention > 0) return (MonitoringStatus.Critical, "reconnect");
        if (c.Failed > 0) return (MonitoringStatus.Warning, "syncError");
        if (c.Stuck > 0) return (MonitoringStatus.Warning, "syncLate");
        return (MonitoringStatus.Healthy, null);
    }
}
