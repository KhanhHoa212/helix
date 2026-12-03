using FluentValidation;
using Helix.Application.Features.ClassAssistant.Common;

namespace Helix.Application.Features.ClassAssistant.Commands.SendMessage;

public sealed class SendClassAssistantMessageCommandValidator : AbstractValidator<SendClassAssistantMessageCommand>
{
    public SendClassAssistantMessageCommandValidator()
    {
        RuleFor(x => x.Text)
            .Must(text => !string.IsNullOrWhiteSpace(text)).WithMessage("The message cannot be empty.")
            .Must(text => text is null || text.Trim().Length <= ClassAssistantLimits.MaxMessageLength)
            .WithMessage($"The message cannot be longer than {ClassAssistantLimits.MaxMessageLength} characters.");
        RuleFor(x => x.Language)
            .Must(language => language is "vi" or "en").WithMessage("Language must be \"vi\" or \"en\".");
        RuleFor(x => x.ClientMessageId).NotEqual(Guid.Empty).WithMessage("A client message id is required.");
        RuleFor(x => x.ConversationId)
            .Must(id => id is null || id > 0).WithMessage("The conversation id is not valid.");
    }
}
