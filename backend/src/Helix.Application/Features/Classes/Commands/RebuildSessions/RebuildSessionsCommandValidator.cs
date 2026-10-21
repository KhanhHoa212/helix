using FluentValidation;

namespace Helix.Application.Features.Classes.Commands.RebuildSessions;

public class RebuildSessionsCommandValidator : AbstractValidator<RebuildSessionsCommand>
{
    public RebuildSessionsCommandValidator()
    {
        RuleFor(command => command.ClassId)
            .GreaterThan(0).WithMessage("Class is required.");

        RuleFor(command => command.ExpectedClassUpdatedAt)
            .NotEqual(default(DateTimeOffset)).WithMessage("The current class version is required.");

        RuleFor(command => command.MeetingLink)
            .MaximumLength(500)
            .Must(link => string.IsNullOrWhiteSpace(link)
                || Uri.TryCreate(link, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps)
            .WithMessage("Meeting link must be a valid HTTPS URL.");
        RuleFor(command => command.ExpectedSessionsVersion).NotEmpty().Length(64)
            .WithMessage("Review the current session plan before rebuilding.");
        When(x => x.Schedule is not null, () =>
            RuleFor(x => x.Schedule!).SetValidator(new Helix.Application.Features.Classes.DTOs.ClassScheduleConfigurationValidator()));
    }
}
