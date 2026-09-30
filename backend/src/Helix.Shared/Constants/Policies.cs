namespace Helix.Shared.Constants;

/// <summary>
/// Authorization policies registered in Infrastructure DI.
/// Internal hierarchy: Admin &gt; Coordinator &gt; Mentor &gt; Student.
/// HopeSchoolRepresentative sits OUTSIDE this hierarchy — use
/// <c>[Authorize(Roles = Roles.HopeSchoolRepresentative)]</c> for its endpoints (BR-06).
///
/// Mapping:
/// - AdminOnly: Admin (user management, audit log, system config)
/// - CoordinatorOrAbove: Admin, Coordinator (programs, courses, classes, enrollment review, matching confirm)
/// - MentorOrAbove: Admin, Coordinator, Mentor (sessions, materials, attendance, assignments, grading)
/// - StudentOrAbove: Admin, Coordinator, Mentor, Student (student portal read/submit endpoints)
///
/// Usage: <c>[Authorize(Policy = Policies.MentorOrAbove)]</c> on controllers/actions.
/// </summary>
public static class Policies
{
    public const string AdminOnly = "AdminOnly";
    public const string CoordinatorOrAbove = "CoordinatorOrAbove";
    public const string MentorOrAbove = "MentorOrAbove";
    public const string StudentOrAbove = "StudentOrAbove";
    public const string StudentImportsRead = "StudentImportsRead";
}
