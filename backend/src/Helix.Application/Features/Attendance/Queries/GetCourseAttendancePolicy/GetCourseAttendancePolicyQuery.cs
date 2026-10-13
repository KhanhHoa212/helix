using Helix.Application.Features.Attendance.DTOs;
using MediatR;

namespace Helix.Application.Features.Attendance.Queries.GetCourseAttendancePolicy;

public sealed record GetCourseAttendancePolicyQuery(long CourseId) : IRequest<CourseAttendancePolicyDto>;
