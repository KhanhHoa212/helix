using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Auth.Commands.ResetPassword;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class ResetPasswordCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityMock = new();
    private readonly ResetPasswordCommandHandler _handler;

    public ResetPasswordCommandHandlerTests()
    {
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("NEW_HASHED_PW");
        _handler = new ResetPasswordCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            Mock.Of<ILogger<ResetPasswordCommandHandler>>());
    }

    [Fact]
    public async Task Handle_WithValidToken_ResetsPasswordClearsTokenAndRevokesActiveSessions()
    {
        // Arrange
        var user = new User
        {
            Id = 20,
            Email = "student@helix.local",
            PasswordHash = "OLD_HASH",
            Status = UserStatus.Active,
            PasswordResetToken = "valid_reset_token",
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10),
            FailedLoginAttempts = 3,
            LockoutEnd = null
        };

        var refreshToken1 = new RefreshToken
        {
            Id = 1,
            UserId = 20,
            Token = "rt-active",
            IsRevoked = false
        };

        var refreshToken2 = new RefreshToken
        {
            Id = 2,
            UserId = 20,
            Token = "rt-already-revoked",
            IsRevoked = true
        };

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.RefreshTokens)
            .Returns(new List<RefreshToken> { refreshToken1, refreshToken2 }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ResetPasswordCommand("valid_reset_token", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        Assert.Contains("reset successfully", result.Message);
        Assert.Equal("NEW_HASHED_PW", user.PasswordHash);
        Assert.Null(user.PasswordResetToken);
        Assert.Null(user.PasswordResetTokenExpiresAt);
        Assert.Equal(0, user.FailedLoginAttempts);
        Assert.Null(user.LockoutEnd);

        // Session revocation check (reason must stay inside
        // ck_refresh_tokens_revoked_reason + MaxLength(20)).
        Assert.True(refreshToken1.IsRevoked);
        Assert.Equal("compromised", refreshToken1.RevokedReason);
        Assert.NotNull(refreshToken1.RevokedAt);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenTokenNotFound_ReturnsFailureWithoutModifyingDatabase()
    {
        // Arrange
        _contextMock.Setup(c => c.Users)
            .Returns(new List<User>().BuildMockDbSet().Object);

        var command = new ResetPasswordCommand("non_existent_token", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("Invalid or expired password reset link", result.Message);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTokenExpired_ClearsTokenAndReturnsFailure()
    {
        // Arrange — Token expired 2 minutes ago
        var user = new User
        {
            Id = 21,
            Email = "expired@helix.local",
            PasswordHash = "OLD_HASH",
            Status = UserStatus.Active,
            PasswordResetToken = "expired_token",
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-2)
        };

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ResetPasswordCommand("expired_token", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("expired (valid for 15 minutes)", result.Message);
        Assert.Null(user.PasswordResetToken); // Token consumed/cleared to prevent replay
        Assert.Null(user.PasswordResetTokenExpiresAt);
        Assert.Equal("OLD_HASH", user.PasswordHash); // Password was NOT changed

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenUserWasLockedOut_ClearsLockoutOnSuccessfulReset()
    {
        // Arrange — Account locked due to BR-01 failed attempts, resetting password restores access
        var user = new User
        {
            Id = 22,
            Email = "locked-student@helix.local",
            PasswordHash = "OLD_HASH",
            Status = UserStatus.Active,
            PasswordResetToken = "reset_token_lockout",
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(12),
            FailedLoginAttempts = 5,
            LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(20)
        };

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.RefreshTokens)
            .Returns(new List<RefreshToken>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ResetPasswordCommand("reset_token_lockout", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        Assert.Equal(0, user.FailedLoginAttempts);
        Assert.Null(user.LockoutEnd);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
