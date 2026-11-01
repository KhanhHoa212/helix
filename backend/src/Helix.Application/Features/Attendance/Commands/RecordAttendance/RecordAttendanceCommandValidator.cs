using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Attendance.Commands.RecordAttendance;

public class RecordAttendanceCommandValidator : AbstractValidator<RecordAttendanceCommand>
{
    public RecordAttendanceCommandValidator()
    {
        RuleFor(command => command.SessionId).GreaterThan(0);
        RuleFor(command => command.StudentId).GreaterThan(0);
        RuleFor(command => command.Status)
            .Must(status => status is AttendanceStatus.Present or AttendanceStatus.Absent)
            .WithMessage("Choose Present or Absent.");
        RuleFor(command => command.Note).MaximumLength(255);
        RuleFor(command => command.CorrectionReason).MaximumLength(255);
    }
}
