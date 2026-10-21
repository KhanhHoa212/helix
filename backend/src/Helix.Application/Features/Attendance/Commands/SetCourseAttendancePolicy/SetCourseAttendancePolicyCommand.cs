using Helix.Application.Common.Security;
using Helix.Application.Features.Attendance.DTOs;
using MediatR;

namespace Helix.Application.Features.Attendance.Commands.SetCourseAttendancePolicy;

public sealed record SetCourseAttendancePolicyCommand(long CourseId, int? MaxAbsences,
    DateTimeOffset? ExpectedUpdatedAt) : IRequest<CourseAttendancePolicyDto>, IAuditableCommand
{
    public string AuditAction => "Course.AttendanceLimitChanged";
    public string AuditEntityType => "Course";
    public string AuditEntityId => CourseId.ToString(System.Globalization.CultureInfo.InvariantCulture);
    public string AuditDetails => MaxAbsences is int limit ? $"MaxAbsences={limit}" : "MaxAbsences=NotConfigured";
}
