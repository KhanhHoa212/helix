using Helix.Application.Features.Auth.Commands.SetupPassword;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class SetupPasswordCommandValidatorTests
{
    private readonly SetupPasswordCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenTokenEmpty_Fails()
    {
        var command = new SetupPasswordCommand("", "ValidPassword123!");
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Token");
    }

    [Fact]
    public void Validate_WhenPasswordTooShort_Fails()
    {
        var command = new SetupPasswordCommand("some_token", "short");
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Password");
    }

    [Fact]
    public void Validate_WhenValid_Passes()
    {
        var command = new SetupPasswordCommand("valid_token", "ValidPassword123!");
        var result = _validator.Validate(command);
        Assert.True(result.IsValid);
    }
}
