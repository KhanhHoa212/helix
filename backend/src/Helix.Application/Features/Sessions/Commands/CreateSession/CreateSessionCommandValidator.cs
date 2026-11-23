using FluentValidation;

namespace Helix.Application.Features.Sessions.Commands.CreateSession;

public class CreateSessionCommandValidator : AbstractValidator<CreateSessionCommand>
{
    public CreateSessionCommandValidator()
    {
        RuleFor(x => x.ClassId)
            .GreaterThan(0).WithMessage("Class is required.");

        RuleFor(x => x.MentorId)
            .GreaterThan(0).WithMessage("Mentor is required.");

        RuleFor(x => x.SessionDate)
            .NotEqual(default(DateOnly)).WithMessage("Session date is required.");

        RuleFor(x => x.EndTime)
            .GreaterThan(x => x.StartTime)
            .WithMessage("End time must be later than start time.");

        RuleFor(x => x.MeetingLink)
            .MaximumLength(500)
            .Must(MeetingLinks.IsValidOrEmpty)
            .WithMessage(MeetingLinks.InvalidMessage);
    }
}
