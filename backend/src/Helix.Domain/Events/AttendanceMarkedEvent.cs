using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Events;

public class AttendanceMarkedEvent : DomainEvent
{
    public long SessionId { get; }

    public long StudentId { get; }

    public AttendanceStatus Status { get; }

    public AttendanceMarkedEvent(long sessionId, long studentId, AttendanceStatus status)
    {
        SessionId = sessionId;
        StudentId = studentId;
        Status = status;
    }
}
