using FluentValidation;

namespace Helix.Application.Features.Attendance.Commands.FinalizeAttendance;

public class FinalizeAttendanceCommandValidator : AbstractValidator<FinalizeAttendanceCommand>
{
    public FinalizeAttendanceCommandValidator() => RuleFor(command => command.AfterSessionId).GreaterThanOrEqualTo(0);
}
