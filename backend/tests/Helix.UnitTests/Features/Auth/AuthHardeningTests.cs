using FluentValidation;
using Helix.API.Controllers;
using Helix.Application.Common.Security;
using Helix.Application.Features.Auth.Commands.ResetPassword;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class PasswordRulesTests
{
    private sealed class Probe : AbstractValidator<string>
    {
        public Probe() => RuleFor(p => p).WithinBcryptLimit();
    }

    [Fact]
    public void WithinBcryptLimit_72AsciiBytes_Passes() =>
        Assert.True(new Probe().Validate(new string('a', 72)).IsValid);

    [Fact]
    public void WithinBcryptLimit_VietnameseOver72Bytes_Fails()
    {
        // 30 characters but 90 bytes: BCrypt would silently ignore the tail.
        var password = string.Concat(Enumerable.Repeat("ằ", 30));

        Assert.False(new Probe().Validate(password).IsValid);
    }

    [Fact]
    public void ResetPasswordValidator_AppliesByteLimit()
    {
        var result = new ResetPasswordCommandValidator()
            .Validate(new ResetPasswordCommand("token", string.Concat(Enumerable.Repeat("ằ", 30))));

        Assert.False(result.IsValid);
    }
}

public class AuthControllerMetadataTests
{
    [Fact]
    public void Truncate_OversizedUserAgent_FitsColumn()
    {
        var value = AuthController.Truncate(new string('u', 2000), AuthController.MaxUserAgentLength);

        Assert.Equal(AuthController.MaxUserAgentLength, value!.Length);
    }

    [Fact]
    public void Truncate_Empty_ReturnsNull() =>
        Assert.Null(AuthController.Truncate("", AuthController.MaxUserAgentLength));
}
