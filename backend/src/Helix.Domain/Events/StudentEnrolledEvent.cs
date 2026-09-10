using Helix.Domain.Common;

namespace Helix.Domain.Events;

public class StudentEnrolledEvent : DomainEvent
{
    public long StudentId { get; }

    public long ClassId { get; }

    public StudentEnrolledEvent(long studentId, long classId)
    {
        StudentId = studentId;
        ClassId = classId;
    }
}
