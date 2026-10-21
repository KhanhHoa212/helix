using FluentValidation.TestHelper;
using Helix.Application.Features.Auth.Commands.ResetPassword;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class ResetPasswordCommandValidatorTests
{
    private readonly ResetPasswordCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenTokenAndPasswordValid_Passes()
    {
        var command = new ResetPasswordCommand("valid_token_123", "StrongPass123!");
        var result = _validator.TestValidate(command);
        result.ShouldNotHaveAnyValidationErrors();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Validate_WhenTokenEmpty_Fails(string? token)
    {
        var command = new ResetPasswordCommand(token!, "StrongPass123!");
        var result = _validator.TestValidate(command);
        result.ShouldHaveValidationErrorFor(x => x.Token);
    }

    [Theory]
    [InlineData("")]
    [InlineData("short")]
    [InlineData("1234567")]
    public void Validate_WhenPasswordShorterThan8Chars_Fails(string password)
    {
        var command = new ResetPasswordCommand("valid_token", password);
        var result = _validator.TestValidate(command);
        result.ShouldHaveValidationErrorFor(x => x.NewPassword);
    }
}
