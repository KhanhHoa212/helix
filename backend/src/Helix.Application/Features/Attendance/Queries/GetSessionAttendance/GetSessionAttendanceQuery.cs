using Helix.Application.Features.Attendance.DTOs;
using MediatR;

namespace Helix.Application.Features.Attendance.Queries.GetSessionAttendance;

public record GetSessionAttendanceQuery(long SessionId) : IRequest<IReadOnlyList<AttendanceDto>>;
