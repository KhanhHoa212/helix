using Helix.Application.Common.Security;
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
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<INotificationRealtimeService> _realtimeMock = new();
    private readonly List<AuditLog> _auditLogs = new();
    private readonly ResetPasswordCommandHandler _handler;

    public ResetPasswordCommandHandlerTests()
    {
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("NEW_HASHED_PW");
        // Default to the real clock; tests that assert exact timestamps set a fixed clock.
        _clockMock.Setup(c => c.UtcNow).Returns(() => DateTime.UtcNow);
        var auditSet = _auditLogs.BuildMockDbSet();
        auditSet.Setup(s => s.Add(It.IsAny<AuditLog>()))
            .Callback<AuditLog>(_auditLogs.Add)
            .Returns((AuditLog _) => null!);
        _contextMock.Setup(c => c.AuditLogs).Returns(auditSet.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _currentUserMock.SetupGet(u => u.IpAddress).Returns("198.51.100.4");
        _handler = new ResetPasswordCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _clockMock.Object,
            _currentUserMock.Object,
            Mock.Of<ILogger<ResetPasswordCommandHandler>>(),
            _realtimeMock.Object);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_WhenResetConsumed_NotifiesDevicesAndSurvivesRealtimeFailure(bool realtimeThrows)
    {
        // Arrange
        var user = new User
        {
            Id = 31, Email = "rt@helix.local", PasswordHash = "OLD", Status = UserStatus.Active,
            PasswordResetToken = OneTimeToken.Hash("rt_token"),
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        if (realtimeThrows)
        {
            _realtimeMock.Setup(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("hub down"));
        }

        // Act
        var result = await _handler.Handle(new ResetPasswordCommand("rt_token", "BrandNewPass123!"), CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        _realtimeMock.Verify(r => r.NotifySessionsRevokedAsync(31, It.IsAny<CancellationToken>()), Times.Once);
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
            PasswordResetToken = OneTimeToken.Hash("valid_reset_token"),
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10),
            FailedLoginAttempts = 3,
            LockoutEnd = null
        };

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                OneTimeToken.Hash("valid_reset_token"), "NEW_HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var command = new ResetPasswordCommand("valid_reset_token", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert — the atomic conditional UPDATE performs the password change, token
        // consumption and lockout reset (single-use gate, BR-02).
        Assert.True(result.Success);
        Assert.Contains("reset successfully", result.Message);
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            OneTimeToken.Hash("valid_reset_token"), "NEW_HASHED_PW", new DateTimeOffset(now), It.IsAny<CancellationToken>()), Times.Once);

        // AUTH-03: ending the sessions happens inside the same statement as the password change
        // (ConsumePasswordResetTokenAsync), never as a separate step that could fail on its own.
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);

        // The only SaveChanges is the audit row, written by the account itself.
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        var row = Assert.Single(_auditLogs);
        Assert.Equal("Auth.PasswordReset", row.Action);
        Assert.Equal(20, row.ActorUserId);
        Assert.Equal("User", row.EntityType);
        Assert.Equal("20", row.EntityId);
        Assert.Equal("198.51.100.4", row.IpAddress);
        Assert.DoesNotContain("valid_reset_token", row.Details);
        Assert.DoesNotContain("BrandNewPass123!", row.Details);
    }

    [Fact]
    public async Task Handle_WhenAuditSaveFailsAfterReset_StillReportsSuccess()
    {
        // Arrange — the password is already changed by the atomic statement.
        var user = new User
        {
            Id = 21,
            Email = "student2@helix.local",
            Status = UserStatus.Active,
            PasswordResetToken = OneTimeToken.Hash("audit_fail_token"),
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("db down"));

        // Act
        var result = await _handler.Handle(new ResetPasswordCommand("audit_fail_token", "BrandNewPass123!"), CancellationToken.None);

        // Assert
        Assert.True(result.Success);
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
            PasswordResetToken = OneTimeToken.Hash("raced_token"),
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
        Assert.Empty(_auditLogs);
        Assert.Contains("Invalid or expired", result.Message);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserStatus.Pending)]
    [InlineData(UserStatus.Inactive)]
    public async Task Handle_WhenAccountIsNotActive_RejectsAndClearsTokenWithoutChangingPassword(UserStatus status)
    {
        // Arrange — a link issued before the account stopped being Active must not be usable.
        var user = new User
        {
            Id = 32,
            Email = "not-active@helix.local",
            PasswordHash = "OLD_HASH",
            Status = status,
            PasswordResetToken = OneTimeToken.Hash("not_active_token"),
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);

        // Act
        var result = await _handler.Handle(
            new ResetPasswordCommand("not_active_token", "BrandNewPass123!"), CancellationToken.None);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("Invalid or expired password reset link", result.Message);
        Assert.Null(user.PasswordResetToken);
        Assert.Null(user.PasswordResetTokenExpiresAt);
        Assert.Equal("OLD_HASH", user.PasswordHash);
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        Assert.Empty(_auditLogs);
        _realtimeMock.Verify(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()), Times.Never);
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
            PasswordResetToken = OneTimeToken.Hash("no_expiry_token"),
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
            PasswordResetToken = OneTimeToken.Hash("expired_token"),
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
            PasswordResetToken = OneTimeToken.Hash("reset_token_lockout"),
            PasswordResetTokenExpiresAt = DateTimeOffset.UtcNow.AddMinutes(12),
            FailedLoginAttempts = 5,
            LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(20)
        };

        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ConsumePasswordResetTokenAsync(
                OneTimeToken.Hash("reset_token_lockout"), "NEW_HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var command = new ResetPasswordCommand("reset_token_lockout", "BrandNewPass123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        _contextMock.Verify(c => c.ConsumePasswordResetTokenAsync(
            OneTimeToken.Hash("reset_token_lockout"), "NEW_HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        // Only the audit row is saved after the atomic reset.
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal("Auth.PasswordReset", Assert.Single(_auditLogs).Action);
    }
}
