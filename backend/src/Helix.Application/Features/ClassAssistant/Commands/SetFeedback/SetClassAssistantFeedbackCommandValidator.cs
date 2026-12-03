using FluentValidation;

namespace Helix.Application.Features.ClassAssistant.Commands.SetFeedback;

public sealed class SetClassAssistantFeedbackCommandValidator : AbstractValidator<SetClassAssistantFeedbackCommand>
{
    public SetClassAssistantFeedbackCommandValidator()
    {
        RuleFor(x => x.MessageId).GreaterThan(0);
        RuleFor(x => x.Rating)
            .Must(rating => rating is null or 1 or -1).WithMessage("The rating must be 1, -1 or empty.");
    }
}
