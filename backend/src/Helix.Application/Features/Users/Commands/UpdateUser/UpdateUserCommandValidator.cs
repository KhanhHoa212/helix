using FluentValidation;

namespace Helix.Application.Features.Users.Commands.UpdateUser;

public class UpdateUserCommandValidator : AbstractValidator<UpdateUserCommand>
{
    public UpdateUserCommandValidator()
    {
        RuleFor(x => x.Id)
            .GreaterThan(0);

        RuleFor(x => x.FullName)
            .NotEmpty().WithMessage("Full name is required.")
            .MaximumLength(150).WithMessage("Full name must not exceed 150 characters.");

        When(x => !string.IsNullOrWhiteSpace(x.Phone), () =>
        {
            RuleFor(x => x.Phone!)
                .MaximumLength(20).WithMessage("Phone must not exceed 20 characters.")
                .Must(UserAdminGuards.IsValidPhoneNumber)
                .WithMessage("Invalid phone number format. Please enter a valid 10-digit Vietnamese phone number or international format.");
        });

        RuleFor(x => x.Role)
            .IsInEnum().WithMessage("Invalid role selected.");

        RuleFor(x => x.Status)
            .IsInEnum().WithMessage("Invalid status selected.");

        RuleFor(x => x.ExpectedUpdatedAt)
            .NotEmpty().WithMessage("The account version is required. Reload the account and try again.");
    }
}
