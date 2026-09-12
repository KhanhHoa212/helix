using FluentValidation;

namespace Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;

public class ChangeSessionStatusCommandValidator : AbstractValidator<ChangeSessionStatusCommand>
{
    public ChangeSessionStatusCommandValidator()
    {
        RuleFor(command => command.SessionId).GreaterThan(0);
        RuleFor(command => command.Status).Must(status => status is Domain.Enums.SessionStatus.Done or Domain.Enums.SessionStatus.Cancelled)
            .WithMessage("Only Done or Cancelled is a supported status action.");
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
