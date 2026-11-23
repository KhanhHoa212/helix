using FluentValidation;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Auth.Commands.ResetPassword;
using Helix.Application.Features.Users.Commands.UnlinkGoogleAccount;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;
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

public class UnlinkGoogleAccountCommandHandlerTests
{
    private static UnlinkGoogleAccountCommandHandler Handler(List<User> users, Mock<IApplicationDbContext> context)
    {
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        context.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        var clock = new Mock<Helix.Application.Contracts.Services.IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 19, 8, 0, 0, DateTimeKind.Utc));
        return new UnlinkGoogleAccountCommandHandler(
            context.Object, clock.Object, Mock.Of<ILogger<UnlinkGoogleAccountCommandHandler>>());
    }

    [Fact]
    public async Task Handle_LinkedAccount_ClearsGoogleIdAndEndsEverySession()
    {
        var user = new User { Id = 5, Email = "a@example.com", Role = UserRole.Student, GoogleId = "sub" };
        var context = new Mock<IApplicationDbContext>();

        await Handler([user], context).Handle(new UnlinkGoogleAccountCommand(5), CancellationToken.None);

        Assert.Null(user.GoogleId);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        // Sessions opened with the old identity must not survive the unlink.
        context.Verify(c => c.RevokeUserRefreshTokensAsync(
            5, "compromised", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_NotLinked_DoesNotEndSessions()
    {
        var user = new User { Id = 5, Email = "a@example.com", Role = UserRole.Student };
        var context = new Mock<IApplicationDbContext>();

        await Assert.ThrowsAsync<ConflictException>(
            () => Handler([user], context).Handle(new UnlinkGoogleAccountCommand(5), CancellationToken.None));

        context.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_NotLinked_ThrowsConflict()
    {
        var user = new User { Id = 5, Email = "a@example.com", Role = UserRole.Student };

        await Assert.ThrowsAsync<ConflictException>(
            () => Handler([user], new Mock<IApplicationDbContext>()).Handle(new UnlinkGoogleAccountCommand(5), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_UnknownUser_ThrowsNotFound() =>
        await Assert.ThrowsAsync<NotFoundException>(
            () => Handler([], new Mock<IApplicationDbContext>()).Handle(new UnlinkGoogleAccountCommand(5), CancellationToken.None));
}
