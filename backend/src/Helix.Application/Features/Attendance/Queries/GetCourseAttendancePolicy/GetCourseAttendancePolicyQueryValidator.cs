using FluentValidation;

namespace Helix.Application.Features.Attendance.Queries.GetCourseAttendancePolicy;

public sealed class GetCourseAttendancePolicyQueryValidator : AbstractValidator<GetCourseAttendancePolicyQuery>
{
    public GetCourseAttendancePolicyQueryValidator() => RuleFor(query => query.CourseId).GreaterThan(0);
}
