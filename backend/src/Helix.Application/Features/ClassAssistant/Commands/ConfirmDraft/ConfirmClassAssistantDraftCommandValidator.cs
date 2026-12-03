using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmDraft;

public sealed class ConfirmClassAssistantDraftCommandValidator : AbstractValidator<ConfirmClassAssistantDraftCommand>
{
    public ConfirmClassAssistantDraftCommandValidator()
    {
        RuleFor(x => x.ConversationId).GreaterThan(0);
        RuleFor(x => x.ExpectedVersion).NotEqual(default(DateTimeOffset));
        RuleFor(x => x.Language).Must(language => language is "vi" or "en").WithMessage("Language must be vi or en.");
    }
}
