using FluentValidation;

namespace Helix.Application.Features.Auth.Commands.GoogleLogin;

public class GoogleLoginCommandValidator : AbstractValidator<GoogleLoginCommand>
{
    public GoogleLoginCommandValidator()
    {
        RuleFor(x => x.Credential)
            .NotEmpty().WithMessage("Google credential token is required.");
    }
}
