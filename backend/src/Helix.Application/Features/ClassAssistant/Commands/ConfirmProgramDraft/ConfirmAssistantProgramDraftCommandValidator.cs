using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmProgramDraft;

public sealed class ConfirmAssistantProgramDraftCommandValidator : AbstractValidator<ConfirmAssistantProgramDraftCommand>
{
    public ConfirmAssistantProgramDraftCommandValidator()
    {
        RuleFor(x => x.ConversationId).GreaterThan(0);
        RuleFor(x => x.ExpectedVersion).NotEqual(default(DateTimeOffset));
        RuleFor(x => x.Language).Must(language => language is "vi" or "en").WithMessage("Language must be vi or en.");
    }
}
