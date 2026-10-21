using Helix.Application.Features.Attendance.DTOs;
using MediatR;

namespace Helix.Application.Features.Attendance.Queries.GetClassAttendanceSummary;

public sealed record GetClassAttendanceSummaryQuery(long ClassId, int PageNumber = 1, int PageSize = 20)
    : IRequest<ClassAttendanceSummaryDto>;
