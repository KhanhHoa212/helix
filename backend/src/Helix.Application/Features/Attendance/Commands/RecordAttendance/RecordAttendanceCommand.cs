using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Attendance.Commands.RecordAttendance;

public record RecordAttendanceCommand(
    long SessionId,
    long StudentId,
    AttendanceStatus Status,
    string? Note,
    DateTimeOffset? ExpectedUpdatedAt = null) : IRequest<AttendanceDto>;
