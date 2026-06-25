using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Events;

public class AttendanceMarkedEvent : DomainEvent
{
    public Guid ClassId { get; }

    public Guid StudentId { get; }

    public AttendanceStatus Status { get; }

    public AttendanceMarkedEvent(Guid classId, Guid studentId, AttendanceStatus status)
    {
        ClassId = classId;
        StudentId = studentId;
        Status = status;
    }
}
