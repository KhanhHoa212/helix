using Helix.Application.Features.SystemMonitoring;

namespace Helix.Application.Features.RoleMonitoring;

/// <summary>Whose functions the page watches; decides both the items and how far the data reaches.</summary>
public enum RoleMonitoringScope
{
    /// <summary>The whole academic side: every class, session and review queue.</summary>
    Coordinator,

    /// <summary>The classes and sessions the mentor teaches.</summary>
    Mentor,

    /// <summary>The student's own classes, submissions and attendance.</summary>
    Student,

    /// <summary>Every Hope School student (all Hope School accounts share one dataset) and the lists sent for review.</summary>
    HopeSchool,
}

/// <summary>
/// The "task monitoring" page of a non-admin role: one row per function the role uses, each with the same
/// status language as the admin page so both read alike.
/// </summary>
public sealed record RoleMonitoringDto(
    string Role,
    DateTimeOffset CheckedAt,
    MonitoringStatus Overall,
    bool WorkersEnabled,
    IReadOnlyList<RoleMonitoringItemDto> Items);

/// <summary>
/// One function. The numbers mean what <see cref="RoleMonitoringCounts"/> says for its key; <see cref="Reason"/> names
/// the rule that set <see cref="Status"/>, so the page can say why in a sentence.
/// </summary>
public sealed record RoleMonitoringItemDto(
    string Key,
    MonitoringStatus Status,
    string? Reason,
    int Waiting,
    int Attention,
    int Failed,
    int Done,
    int Stuck,
    DateTimeOffset? At);

/// <summary>
/// Raw counts of one function, read in one round trip. Per key:
/// <list type="bullet">
/// <item><c>attendance</c>: sessions still to teach today · ended without a single mark by the mentor (the system filled
/// them in as absent) · ended over an hour ago and still not closed · ended with attendance taken · — · oldest untaken end.</item>
/// <item><c>grading</c>: latest attempts waiting for a grade · of those, waiting over 3 days · — · graded in 7 days · — · oldest.</item>
/// <item><c>aiFeedback</c>: being generated (for a student: also waiting for the mentor) · generated and waiting for the
/// mentor's review · failed (24 h; student: 7 days) · generated in 24 h (student: released in 7 days) · claimed over
/// 15 minutes ago · oldest waiting review (student: last release).</item>
/// <item><c>scheduledAssignments</c>: scheduled to publish · past their time by 5 minutes · publishing failed · published
/// on schedule in 24 h · — · next publish time.</item>
/// <item><c>attendanceExports</c>: queued or running · — · failed (24 h) · ready (24 h) · running over 10 minutes · oldest.</item>
/// <item><c>googleCalendar</c>: — · needs reconnecting · last sync failed · connected · sync overdue · last sync.</item>
/// <item><c>importReviews</c>, <c>studentLists</c>: lists waiting for review · waiting over 2 days · rejected (7 days, lists
/// only) · reviewed or approved (7 days) · — · oldest waiting.</item>
/// <item><c>questionBank</c>: queued or running · waiting for the coordinator's review (left in the last 7 days) ·
/// failed (24 h) · completed (24 h) · lease expired · oldest.</item>
/// <item><c>assignments</c>: due within 3 days and not submitted · overdue and still accepting work · missed (closed to
/// late work, 14 days) · submitted in 7 days · — · next deadline.</item>
/// <item><c>absences</c>, <c>attendanceRisk</c>: the student's absences (Hope School: students enrolled) · classes at
/// the absence limit · classes over it · sessions attended · — · last absence.</item>
/// <item><c>missedWork</c>: missed submissions in 14 days · students with 3 or more · — · submissions in 7 days · — · —.</item>
/// </list>
/// </summary>
public sealed record RoleMonitoringCounts(
    string Key,
    int Waiting,
    int Attention,
    int Failed,
    int Done,
    int Stuck,
    DateTimeOffset? At);
