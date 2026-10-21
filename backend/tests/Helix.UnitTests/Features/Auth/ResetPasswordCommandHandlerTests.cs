using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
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
    private readonly Mock<IDateTimeService> _clockMock = new();
    private readonly ResetPasswordCommandHandler _handler;

    public ResetPasswordCommandHandlerTests()
    {
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("NEW_HASHED_PW");
        // Default to the real clock; tests that assert exact timestamps set a fixed clock.
        _clockMock.Setup(c => c.UtcNow).Returns(() => DateTime.UtcNow);
        _handler = new ResetPasswordCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _clockMock.Object,
            Mock.Of<ILogger<ResetPasswordCommandHandler>>());
    }

    [Fact]
    public async Task Handle_WithValidToken_ResetsPasswordClearsTokenAndRevokesActiveSessions()
    {
        // Arrange — deterministic clock: the consume call and RevokedAt must use IDateTimeService.
        var now = new DateTime(2026, 6, 1, 12, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);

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

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                "valid_reset_token", "NEW_HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _contextMock.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var command = new ResetPasswordCommand("valid_reset_token", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert — the atomic conditional UPDATE performs the password change, token
        // consumption and lockout reset (single-use gate, BR-02).
        Assert.True(result.Success);
        Assert.Contains("reset successfully", result.Message);
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            "valid_reset_token", "NEW_HASHED_PW", new DateTimeOffset(now), It.IsAny<CancellationToken>()), Times.Once);

        // Revocation is one set-based UPDATE, so a parallel refresh cannot trip the
        // revoked_at concurrency token. Reason must stay inside the DB check constraint.
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            user.Id, "compromised", new DateTimeOffset(now), It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAtomicConsumeLosesRace_ReturnsFailureAndKeepsSessions()
    {
        // Arrange — a concurrent submission consumed the token first; the conditional
        // UPDATE matches 0 rows. The loser must not reset anything or revoke sessions.
        var user = new User
        {
            Id = 30,
            Email = "raced@helix.local",
            PasswordHash = "OLD_HASH",
            Status = UserStatus.Active,
            PasswordResetToken = "raced_token",
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10)
        };
        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

        var command = new ResetPasswordCommand("raced_token", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert — the loser must not revoke the winner's fresh session.
        Assert.False(result.Success);
        Assert.Contains("Invalid or expired", result.Message);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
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
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTokenHasNoExpiry_RejectsAndClearsToken()
    {
        var user = new User
        {
            Id = 23,
            Email = "no-expiry@helix.local",
            PasswordHash = "OLD_HASH",
            Status = UserStatus.Active,
            PasswordResetToken = "no_expiry_token",
            PasswordResetTokenExpiresAt = null
        };

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var result = await _handler.Handle(
            new ResetPasswordCommand("no_expiry_token", "BrandNewPass123!"),
            CancellationToken.None);

        Assert.False(result.Success);
        Assert.Null(user.PasswordResetToken);
        Assert.Null(user.PasswordResetTokenExpiresAt);
        Assert.Equal("OLD_HASH", user.PasswordHash);
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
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
    public async Task Handle_WhenUserWasLockedOut_ConsumesTokenForLockedAccountAndResetsAccess()
    {
        // Arrange — Account locked due to BR-01 failed attempts; resetting the password must
        // clear the lockout via the same atomic consume statement (which also sets
        // failed_login_attempts = 0 and lockout_end = NULL inside the UPDATE).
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
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                "reset_token_lockout", "NEW_HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _contextMock.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(0);

        var command = new ResetPasswordCommand("reset_token_lockout", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            "reset_token_lockout", "NEW_HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            user.Id, "compromised", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
