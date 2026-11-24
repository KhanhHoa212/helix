namespace Helix.Application.Features.Enrollments.Common;

/// <summary>Stable codes for enrollment 409 responses; the frontend localizes by code.</summary>
public static class EnrollmentConflictCodes
{
    public const string ClassClosed = "ENROLLMENT_CLASS_CLOSED";
    public const string NotEnrolled = "ENROLLMENT_NOT_ACTIVE";
    public const string AlreadyActive = "ENROLLMENT_ALREADY_ACTIVE";
}
