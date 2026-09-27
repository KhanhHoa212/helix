using FluentValidation.TestHelper;
using Helix.Application.Features.Users.Commands.ResendActivationEmail;

namespace Helix.UnitTests.Features.Users;

public class ResendActivationEmailCommandValidatorTests
{
    private readonly ResendActivationEmailCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenUserIdIsZeroOrNegative_HasValidationError()
    {
        var result = _validator.TestValidate(new ResendActivationEmailCommand(0));
        result.ShouldHaveValidationErrorFor(x => x.UserId);
    }

    [Fact]
    public void Validate_WhenUserIdIsPositive_PassesValidation()
    {
        var result = _validator.TestValidate(new ResendActivationEmailCommand(42));
        result.ShouldNotHaveAnyValidationErrors();
    }
}
