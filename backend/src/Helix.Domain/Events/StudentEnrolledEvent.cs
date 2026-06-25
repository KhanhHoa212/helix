using Helix.Domain.Common;

namespace Helix.Domain.Events;

public class StudentEnrolledEvent : DomainEvent
{
    public Guid StudentId { get; }

    public Guid ClassId { get; }

    public StudentEnrolledEvent(Guid studentId, Guid classId)
    {
        StudentId = studentId;
        ClassId = classId;
    }
}
