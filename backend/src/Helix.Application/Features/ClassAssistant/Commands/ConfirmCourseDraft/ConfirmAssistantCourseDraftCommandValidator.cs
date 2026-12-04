using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmCourseDraft;

public sealed class ConfirmAssistantCourseDraftCommandValidator : AbstractValidator<ConfirmAssistantCourseDraftCommand>
{
    public ConfirmAssistantCourseDraftCommandValidator()
    {
        RuleFor(x => x.ConversationId).GreaterThan(0);
        RuleFor(x => x.ExpectedVersion).NotEqual(default(DateTimeOffset));
        RuleFor(x => x.Language).Must(language => language is "vi" or "en").WithMessage("Language must be vi or en.");
    }
}
