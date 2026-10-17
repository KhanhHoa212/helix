using FluentValidation;

namespace Helix.Application.Features.Attendance.Commands.SetCourseAttendancePolicy;

public sealed class SetCourseAttendancePolicyCommandValidator : AbstractValidator<SetCourseAttendancePolicyCommand>
{
    public SetCourseAttendancePolicyCommandValidator()
    {
        RuleFor(command => command.CourseId).GreaterThan(0);
        RuleFor(command => command.MaxAbsences).GreaterThanOrEqualTo(0);
    }
}
