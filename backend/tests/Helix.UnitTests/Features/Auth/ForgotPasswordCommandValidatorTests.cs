using FluentValidation.TestHelper;
using Helix.Application.Features.Auth.Commands.ForgotPassword;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class ForgotPasswordCommandValidatorTests
{
    private readonly ForgotPasswordCommandValidator _validator = new();

    [Theory]
    [InlineData("valid.user@helix.local")]
    [InlineData("admin@example.com")]
    public void Validate_WhenEmailValid_Passes(string email)
    {
        var result = _validator.TestValidate(new ForgotPasswordCommand(email));
        result.ShouldNotHaveAnyValidationErrors();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Validate_WhenEmailEmpty_Fails(string? email)
    {
        var result = _validator.TestValidate(new ForgotPasswordCommand(email!));
        result.ShouldHaveValidationErrorFor(x => x.Email);
    }

    [Theory]
    [InlineData("not-an-email")]
    [InlineData("@missing-user.com")]
    public void Validate_WhenEmailFormatInvalid_Fails(string email)
    {
        var result = _validator.TestValidate(new ForgotPasswordCommand(email));
        result.ShouldHaveValidationErrorFor(x => x.Email);
    }
}
