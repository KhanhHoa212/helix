using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Helix.Application.Common.Security;

namespace Helix.Application.Features.Attendance.Commands.RecordAttendance;

public record RecordAttendanceCommand(
    long SessionId,
    long StudentId,
    AttendanceStatus Status,
    string? Note,
    DateTimeOffset? ExpectedUpdatedAt = null, string? CorrectionReason = null) : IRequest<AttendanceDto>, IAuditableCommand
{
    public string AuditAction => "Attendance.Recorded";
    public string AuditEntityType => "Attendance";
    public string AuditEntityId => $"{SessionId}:{StudentId}";
    public string AuditDetails => $"Status={Status}";
}
