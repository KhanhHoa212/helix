using FluentValidation;

namespace Helix.Application.Features.Users.Commands.ResendActivationEmail;

public class ResendActivationEmailCommandValidator : AbstractValidator<ResendActivationEmailCommand>
{
    public ResendActivationEmailCommandValidator()
    {
        RuleFor(x => x.UserId)
            .GreaterThan(0).WithMessage("Invalid user id.");
    }
}
