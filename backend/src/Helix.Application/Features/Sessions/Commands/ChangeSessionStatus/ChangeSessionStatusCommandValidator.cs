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
        RuleFor(command => command.Reason).MaximumLength(500);
        When(command => command.Status == Domain.Enums.SessionStatus.Cancelled, () =>
            RuleFor(command => command.Reason).Must(reason => !string.IsNullOrWhiteSpace(reason))
                .WithMessage("Enter a reason for cancelling this session."));
    }
}
