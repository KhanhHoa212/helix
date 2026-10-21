using Helix.Application.Common.Responses;
using Helix.Application.Features.Attendance.DTOs;
using MediatR;

namespace Helix.Application.Features.Attendance.Queries.GetSessionAttendance;

public record GetSessionAttendanceQuery(long SessionId, int PageNumber = 1, int PageSize = 20)
    : IRequest<PagedResponse<AttendanceDto>>;
