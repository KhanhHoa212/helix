namespace Helix.Application.Features.Dashboard;

// GET, school views and exports use the same result-filter contract.
public static class MonitoringFilters
{
    public static string[] Problems(string view) => view switch
    {
        "operations" => ["All", "MissingMentor", "MissingPeriod", "NoSessions", "Full", "InProgressMissingSetup", "UpcomingMissingSetup", "MissingSetup", "InProgress", "Upcoming", "StatusReview", "PastEnd"],
        "learning" => ["All", "Absent", "Unrecorded", "MissingWork"],
        "students" => ["Attention", "All", "Absent", "Unrecorded", "MissingWork", "NoEvidence"],
        _ => ["All"]
    };
    public static bool AllowsProblem(string view, string? value) => value == null || Problems(view).Contains(value);
    public static bool AllowsSort(string view, string? value) => value == null || (view switch
    {
        "operations" => new[] { "priority", "name" },
        "students" => ["name", "absence", "missing", "unrecorded"],
        "learning" => ["name", "priority", "score"],
        _ => ["name"]
    }).Contains(value);
}
