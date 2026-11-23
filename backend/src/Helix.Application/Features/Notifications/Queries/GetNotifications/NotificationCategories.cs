namespace Helix.Application.Features.Notifications.Queries.GetNotifications;

/// <summary>The notification list filters the client may request (case-insensitive).</summary>
public static class NotificationCategories
{
    public const string All = "all";
    public const string Classes = "classes";
    public const string Assignments = "assignments";
    public const string System = "system";

    public static readonly IReadOnlySet<string> Known =
        new HashSet<string>([All, Classes, Assignments, System], StringComparer.OrdinalIgnoreCase);
}
