using Helix.Application.Common.Security;
using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Users.Commands.CreateUser;

public class CreateUserCommandValidator : AbstractValidator<CreateUserCommand>
{
    public CreateUserCommandValidator()
    {
        RuleFor(x => x.FullName)
            .NotEmpty().WithMessage("Full name is required.")
            .MaximumLength(150).WithMessage("Full name must not exceed 150 characters.");

        RuleFor(x => x.Email)
            .NotEmpty().WithMessage("Email is required.")
            .EmailAddress().WithMessage("Invalid email format.")
            .MaximumLength(150).WithMessage("Email must not exceed 150 characters.");

        When(x => !string.IsNullOrWhiteSpace(x.Password), () =>
        {
            RuleFor(x => x.Password!)
                .MinimumLength(8).WithMessage("Password must be at least 8 characters.")
                .MaximumLength(100).WithMessage("Password must not exceed 100 characters.")
                .WithinBcryptLimit();
        });

        RuleFor(x => x.Role)
            .IsInEnum().WithMessage("Invalid role.");

        When(x => !string.IsNullOrWhiteSpace(x.Phone), () =>
        {
            RuleFor(x => x.Phone!)
                .MaximumLength(20).WithMessage("Phone must not exceed 20 characters.")
                .Must(UserAdminGuards.IsValidPhoneNumber)
                .WithMessage("Invalid phone number format. Please enter a valid 10-digit Vietnamese phone number or international format.");
        });
    }
}
