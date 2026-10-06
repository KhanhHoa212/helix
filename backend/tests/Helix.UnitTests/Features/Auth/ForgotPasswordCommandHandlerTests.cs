using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.ForgotPassword;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class ForgotPasswordCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IEmailService> _emailMock = new();
    private readonly Mock<IAppUrlService> _urlMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();
    private readonly ForgotPasswordCommandHandler _handler;

    public ForgotPasswordCommandHandlerTests()
    {
        _urlMock
            .Setup(u => u.GetPasswordResetUrl(It.IsAny<string>()))
            .Returns<string>(token => $"http://localhost:5173/auth/reset-password?token={token}");
        _clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);

        _handler = new ForgotPasswordCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            _urlMock.Object,
            _clockMock.Object,
            Mock.Of<ILogger<ForgotPasswordCommandHandler>>());
    }

    [Fact]
    public async Task Handle_WhenUserExistsWithPassword_Generates15MinTokenAndSendsEmail()
    {
        // Arrange
        var user = new User
        {
            Id = 10,
            FullName = "Nguyen Van A",
            Email = "student@helix.local",
            PasswordHash = "hashed-pw",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ForgotPasswordCommand("student@helix.local");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        Assert.NotNull(user.PasswordResetToken);
        Assert.NotNull(user.PasswordResetTokenExpiresAt);
        Assert.True(user.PasswordResetTokenExpiresAt > DateTimeOffset.UtcNow.AddMinutes(14));
        Assert.True(user.PasswordResetTokenExpiresAt <= DateTimeOffset.UtcNow.AddMinutes(15));

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _emailMock.Verify(e => e.SendEmailAsync(
            "student@helix.local",
            It.Is<string>(s => s.Contains("Đặt lại mật khẩu")),
            It.Is<string>(b => b.Contains(user.PasswordResetToken)),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenUserNotFound_ReturnsGenericSuccessMessageWithoutSendingEmail()
    {
        // Arrange — BR-04: Never reveal if an account exists or not
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);

        var command = new ForgotPasswordCommand("nonexistent@helix.local");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _emailMock.Verify(e => e.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserHasEmptyPasswordHash_GeneratesTokenAndSendsEmail()
    {
        // Arrange — User registered with Google SSO only (no local password yet)
        var user = new User
        {
            Id = 11,
            FullName = "Google User",
            Email = "google-only@helix.local",
            PasswordHash = null,
            GoogleId = "google-123",
            Status = UserStatus.Active
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ForgotPasswordCommand("google-only@helix.local");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        Assert.NotNull(user.PasswordResetToken);
        Assert.NotNull(user.PasswordResetTokenExpiresAt);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _emailMock.Verify(e => e.SendEmailAsync(
            "google-only@helix.local",
            It.Is<string>(s => s.Contains("Đặt lại mật khẩu")),
            It.Is<string>(b => b.Contains(user.PasswordResetToken)),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenEmailServiceThrows_DoesNotFailRequest()
    {
        // Arrange — Best effort delivery
        var user = new User
        {
            Id = 12,
            Email = "smtp-fail@helix.local",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _emailMock
            .Setup(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new System.Exception("SMTP server connection timeout"));

        var command = new ForgotPasswordCommand("smtp-fail@helix.local");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert: Request still succeeds with generic message
        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        Assert.NotNull(user.PasswordResetToken);
    }

    [Fact]
    public async Task Handle_EmailIsNormalizedCaseInsensitively()
    {
        // Arrange
        var user = new User
        {
            Id = 13,
            Email = "casetest@helix.local",
            PasswordHash = "hash",
            Status = UserStatus.Active
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ForgotPasswordCommand("  CASETEST@HELIX.LOCAL  ");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        Assert.NotNull(user.PasswordResetToken);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
