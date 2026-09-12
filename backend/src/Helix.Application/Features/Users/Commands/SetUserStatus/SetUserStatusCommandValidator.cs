using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Users.Commands.SetUserStatus;

public class SetUserStatusCommandValidator : AbstractValidator<SetUserStatusCommand>
{
    public SetUserStatusCommandValidator()
    {
        RuleFor(x => x.Id)
            .GreaterThan(0).WithMessage("Invalid user id.");

        RuleFor(x => x.Status)
            .IsInEnum().WithMessage("Invalid status.")
            .Must(s => s is UserStatus.Active or UserStatus.Inactive)
            .WithMessage("Status can only be changed between Active and Inactive. Pending is managed by the Hope School approval workflow.");
    }
}
