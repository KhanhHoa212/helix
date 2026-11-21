namespace Helix.Application.Features.Assignments;

/// <summary>Stable codes for assignment 409 responses; the frontend localizes by code.</summary>
public static class AssignmentConflictCodes
{
    /// <summary>Deleting needs the mentor to confirm the current number of students who submitted.</summary>
    public const string HasSubmissions = "ASSIGNMENT_HAS_SUBMISSIONS";
}
