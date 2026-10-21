using FluentValidation;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionTeachingDetails;

public class UpdateSessionTeachingDetailsCommandValidator : AbstractValidator<UpdateSessionTeachingDetailsCommand>
{
    public UpdateSessionTeachingDetailsCommandValidator()
    {
        RuleFor(command => command.SessionId).GreaterThan(0);
        RuleFor(command => command.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
        RuleFor(command => command.MeetingLink).MaximumLength(500).Must(BeOptionalHttpsUrl)
            .WithMessage("Meeting link must be a valid HTTPS URL.");
        RuleFor(command => command.RecordingLink).MaximumLength(500).Must(BeOptionalHttpsUrl)
            .WithMessage("Recording link must be a valid HTTPS URL.");
        RuleFor(command => command.Title).MaximumLength(255);
    }

    private static bool BeOptionalHttpsUrl(string? value) =>
        string.IsNullOrWhiteSpace(value)
        || Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps;
}
