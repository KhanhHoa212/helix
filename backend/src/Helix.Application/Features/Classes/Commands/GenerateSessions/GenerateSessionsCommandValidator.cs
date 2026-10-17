using FluentValidation;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public class GenerateSessionsCommandValidator : AbstractValidator<GenerateSessionsCommand>
{
    public GenerateSessionsCommandValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.ExpectedClassUpdatedAt).NotEqual(default(DateTimeOffset))
            .WithMessage("The current class version is required. Refresh and review the saved schedule.");
        RuleFor(x => x).Must(x => !x.StartDate.HasValue || !x.EndDate.HasValue || x.EndDate >= x.StartDate)
            .WithMessage("End date must be on or after start date.").WithName("EndDate");
        RuleForEach(x => x.Slots).NotNull().ChildRules(slot =>
        {
            slot.RuleFor(x => x.DayOfWeek).IsInEnum();
            slot.RuleFor(x => x.EndTime).GreaterThan(x => x.StartTime);
        });
        RuleFor(x => x.MeetingLink).MaximumLength(500)
            .Must(link => string.IsNullOrWhiteSpace(link) || Uri.TryCreate(link, UriKind.Absolute, out var uri)
                && uri.Scheme == Uri.UriSchemeHttps)
            .WithMessage("Meeting link must be a valid HTTPS URL.");
    }
}
