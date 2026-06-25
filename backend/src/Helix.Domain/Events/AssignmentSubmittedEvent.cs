using Helix.Domain.Common;

namespace Helix.Domain.Events;

public class AssignmentSubmittedEvent : DomainEvent
{
    public Guid SubmissionId { get; }

    public Guid AssignmentId { get; }

    public Guid StudentId { get; }

    public AssignmentSubmittedEvent(Guid submissionId, Guid assignmentId, Guid studentId)
    {
        SubmissionId = submissionId;
        AssignmentId = assignmentId;
        StudentId = studentId;
    }
}
