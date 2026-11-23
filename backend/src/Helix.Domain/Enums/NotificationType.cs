namespace Helix.Domain.Enums;

public enum NotificationType
{
    NewAssignment = 0,
    GradeReturned = 1,
    DeadlineReminder = 2,
    Enrollment = 3,
    System = 4,
    SessionChanged = 5,
    SessionCancelled = 6,
    SubmissionReceived = 7,
    MaterialAdded = 8,
    /// <summary>A class's mentor changed: the new mentor, the previous one and the enrolled students.</summary>
    MentorAssigned = 9,
    /// <summary>A scheduled assignment publication stopped (deadline passed, mentor or revision changed...).</summary>
    AssignmentScheduleFailed = 10
}
