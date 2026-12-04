using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Commands.DeleteConversation;

public sealed class DeleteClassAssistantConversationCommandValidator : AbstractValidator<DeleteClassAssistantConversationCommand>
{
    public DeleteClassAssistantConversationCommandValidator()
    {
        RuleFor(x => x.Id).GreaterThan(0);
    }
}
