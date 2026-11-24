using FluentValidation;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;

public class UpdateSessionScheduleCommandValidator : AbstractValidator<UpdateSessionScheduleCommand>
{
    public UpdateSessionScheduleCommandValidator()
    {
        RuleFor(command => command.SessionId).GreaterThan(0);
        RuleFor(command => command.MentorId).GreaterThan(0).WithMessage("Mentor is required.");
        RuleFor(command => command.SessionDate).NotEqual(default(DateOnly));
        RuleFor(command => command.EndTime).GreaterThan(command => command.StartTime);
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
        RuleFor(command => command.MeetingLink)
            .MaximumLength(500)
            .Must(MeetingLinks.IsValidOrEmpty)
            .WithMessage(MeetingLinks.InvalidMessage);
    }
}
