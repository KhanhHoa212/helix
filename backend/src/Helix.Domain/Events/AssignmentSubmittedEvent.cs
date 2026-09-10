using Helix.Domain.Common;

namespace Helix.Domain.Events;

public class AssignmentSubmittedEvent : DomainEvent
{
    public long SubmissionId { get; }

    public long AssignmentId { get; }

    public long StudentId { get; }

    public AssignmentSubmittedEvent(long submissionId, long assignmentId, long studentId)
    {
        SubmissionId = submissionId;
        AssignmentId = assignmentId;
        StudentId = studentId;
    }
}
