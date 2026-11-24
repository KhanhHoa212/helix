using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.RefreshSession;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class RefreshSessionCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ITokenService> _tokenServiceMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<INotificationRealtimeService> _realtimeMock = new();
    private readonly List<AuditLog> _auditRows = new();

    private RefreshSessionCommandHandler CreateHandler(DateTimeOffset? utcNow = null)
    {
        var clockMock = new Mock<IDateTimeService>();
        clockMock.Setup(c => c.UtcNow).Returns((utcNow ?? DateTimeOffset.UtcNow).UtcDateTime);
        _tokenServiceMock.Setup(s => s.HashRefreshToken(It.IsAny<string>()))
            .Returns((string token) => "HASH:" + token);
        var auditSet = _auditRows.BuildMockDbSet();
        auditSet.Setup(a => a.Add(It.IsAny<AuditLog>())).Callback<AuditLog>(_auditRows.Add);
        _contextMock.Setup(c => c.AuditLogs).Returns(auditSet.Object);
        _contextMock.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        return new RefreshSessionCommandHandler(
            _contextMock.Object, _tokenServiceMock.Object, clockMock.Object, _currentUserMock.Object,
            NullLogger<RefreshSessionCommandHandler>.Instance, _realtimeMock.Object);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task Handle_WhenTokenIsEmpty_ThrowsUnauthorizedAccessException(string? token)
    {
        // Arrange
        var handler = CreateHandler();
        var command = new RefreshSessionCommand(token!, "127.0.0.1", "TestAgent");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Refresh token không được để trống.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenTokenNotFound_ThrowsUnauthorizedAccessException()
    {
        // Arrange
        var tokens = new List<RefreshToken>().BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        var handler = CreateHandler();
        var command = new RefreshSessionCommand("non-existent-token", "127.0.0.1", "TestAgent");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Phiên đăng nhập không tồn tại hoặc không hợp lệ.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenTokenAlreadyRevoked_ThrowsUnauthorizedAccessException()
    {
        // Arrange
        var storedToken = new RefreshToken
        {
            Id = 1,
            UserId = 10,
            Token = "HASH:revoked-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(1),
            SessionExpiresAt = DateTimeOffset.UtcNow.AddDays(30),
            IsRevoked = true,
            RevokedReason = "logout"
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        var handler = CreateHandler();
        var command = new RefreshSessionCommand("revoked-token", "127.0.0.1", "TestAgent");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Phiên đăng nhập đã bị thu hồi hoặc đã hết hiệu lực.", ex.Message);
    }

    [Theory]
    [InlineData("logout")]
    [InlineData("compromised")]
    [InlineData("expired")]
    public async Task Handle_WhenTokenRevokedForTerminalReason_DoesNotRevokeOtherActiveSessions(string reason)
    {
        // Arrange — a stale tab or delayed request replays a token that was already
        // revoked by logout, password reset/deactivation, or expiry. Another device of
        // the same user still has a live session, which must survive.
        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);
        var revokedToken = new RefreshToken
        {
            Id = 1,
            UserId = 10,
            Token = "HASH:revoked-token",
            ExpiresAt = now.AddDays(1),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = true,
            RevokedReason = reason,
            RevokedAt = now.AddMinutes(-1)
        };
        var otherDeviceToken = new RefreshToken
        {
            Id = 2,
            UserId = 10,
            Token = "HASH:other-device-token",
            ExpiresAt = now.AddDays(7),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = false
        };

        var tokens = new List<RefreshToken> { revokedToken, otherDeviceToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        var handler = CreateHandler(now);
        var command = new RefreshSessionCommand("revoked-token", "127.0.0.1", "StaleTab");

        // Act & Assert
        await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.False(otherDeviceToken.IsRevoked);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenRotatedTokenReplayedAfterGracePeriodFromOtherClient_RevokesAllActiveTokensForUser()
    {
        // Arrange - attacker replays a rotated token long after the legitimate rotation,
        // while the user still has an active token.
        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);
        var revokedToken = new RefreshToken
        {
            Id = 1,
            UserId = 10,
            Token = "HASH:compromised-token",
            ExpiresAt = now.AddDays(1),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = true,
            RevokedReason = "rotated",
            RevokedAt = now.AddMinutes(-1),
            ReplacedByToken = "HASH:legitimate-active-token"
        };
        var activeToken = new RefreshToken
        {
            Id = 2,
            UserId = 10,
            Token = "HASH:legitimate-active-token",
            ExpiresAt = now.AddDays(7),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = false
        };
        var otherUserToken = new RefreshToken
        {
            Id = 3,
            UserId = 99,
            Token = "HASH:other-user-token",
            ExpiresAt = now.AddDays(7),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = false
        };

        var tokens = new List<RefreshToken> { revokedToken, activeToken, otherUserToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var handler = CreateHandler(now);
        var command = new RefreshSessionCommand("compromised-token", "127.0.0.1", "AttackerAgent");

        // Act & Assert
        await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        // Set-based revocation (also bumps security_version); reason must stay inside
        // ck_refresh_tokens_revoked_reason + MaxLength(20).
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            10, "compromised", now, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Single(_auditRows);
        Assert.Equal("Auth.RefreshTokenReuse", _auditRows[0].Action);
        _realtimeMock.Verify(r => r.NotifySessionsRevokedAsync(10, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenRotatedTokenReplayedWithinGracePeriod_DoesNotRevokeWinnerSession()
    {
        // Arrange - two tabs refreshed with the same cookie; this request lost the race
        // and arrives just after the winner committed its new token.
        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);
        var rotatedToken = new RefreshToken
        {
            Id = 1,
            UserId = 10,
            Token = "HASH:rotated-token",
            ExpiresAt = now.AddDays(1),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = true,
            RevokedReason = "rotated",
            RevokedAt = now.AddSeconds(-2),
            ReplacedByToken = "HASH:winner-token"
        };
        var winnerToken = new RefreshToken
        {
            Id = 2,
            UserId = 10,
            Token = "HASH:winner-token",
            ExpiresAt = now.AddDays(7),
            SessionExpiresAt = now.AddDays(30),
            IsRevoked = false
        };

        var tokens = new List<RefreshToken> { rotatedToken, winnerToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        var handler = CreateHandler(now);
        var command = new RefreshSessionCommand("rotated-token", "127.0.0.1", "SecondTab");

        // Act & Assert - the loser is still refused, but the winner keeps its session.
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Phiên đăng nhập đã bị thu hồi hoặc đã hết hiệu lực.", ex.Message);
        Assert.False(winnerToken.IsRevoked);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTokenExpired_RevokesWithExpiredReasonAndThrowsUnauthorizedAccessException()
    {
        // Arrange - token expired 10 minutes ago
        var storedToken = new RefreshToken
        {
            Id = 2,
            UserId = 10,
            Token = "HASH:expired-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-10),
            SessionExpiresAt = DateTimeOffset.UtcNow.AddDays(30),
            IsRevoked = false
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var handler = CreateHandler();
        var command = new RefreshSessionCommand("expired-token", "127.0.0.1", "TestAgent");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Equal("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", ex.Message);
        Assert.True(storedToken.IsRevoked);
        Assert.Equal("expired", storedToken.RevokedReason);
        Assert.NotNull(storedToken.RevokedAt);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenUserStatusIsNotActive_ThrowsUnauthorizedAccessException()
    {
        // Arrange
        var user = new User
        {
            Id = 10,
            Email = "pending@helix.com",
            Status = UserStatus.Pending,
            Role = UserRole.Student
        };
        var storedToken = new RefreshToken
        {
            Id = 3,
            UserId = user.Id,
            Token = "HASH:valid-token-inactive-user",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(2),
            SessionExpiresAt = DateTimeOffset.UtcNow.AddDays(30),
            IsRevoked = false,
            User = user
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        var handler = CreateHandler();
        var command = new RefreshSessionCommand("valid-token-inactive-user", "127.0.0.1", "TestAgent");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Tài khoản của bạn đang ở trạng thái không hoạt động hoặc đang chờ duyệt.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenTokenValidAndActive_RotatesTokenAndReturnsAuthResult()
    {
        // Arrange
        var user = new User
        {
            Id = 10,
            Email = "student@helix.com",
            FullName = "Student Test",
            Status = UserStatus.Active,
            Role = UserRole.Student,
            AvatarUrl = "https://avatar.test/img.png"
        };
        var storedToken = new RefreshToken
        {
            Id = 4,
            UserId = user.Id,
            Token = "HASH:active-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3),
            SessionExpiresAt = DateTimeOffset.UtcNow.AddDays(30),
            IsRevoked = false,
            User = user
        };
        var tokensList = new List<RefreshToken> { storedToken };
        var tokens = tokensList.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        _tokenServiceMock.Setup(s => s.GenerateRefreshToken()).Returns("new-refresh-token-999");
        _tokenServiceMock.Setup(s => s.GenerateAccessToken(user.Id, user.Email, "Student", user.SecurityVersion)).Returns("new-access-token-123");

        var handler = CreateHandler();
        var command = new RefreshSessionCommand("active-token", "192.168.1.1", "ChromeTestAgent");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("new-access-token-123", result.AccessToken);
        Assert.Equal("new-refresh-token-999", result.RefreshToken);
        Assert.Equal("student@helix.com", result.User.Email);
        Assert.Equal("Student", result.User.Role);

        // Verify rotation of old token
        Assert.True(storedToken.IsRevoked);
        Assert.Equal("rotated", storedToken.RevokedReason);
        Assert.Equal("HASH:new-refresh-token-999", storedToken.ReplacedByToken);
        Assert.NotNull(storedToken.RevokedAt);

        // Verify save was called
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenConcurrentRotationWins_ThrowsUnauthorizedAccessExceptionWithoutIssuingSession()
    {
        // Arrange — two requests raced with the same refresh token; the concurrency token on
        // revoked_at makes the loser's UPDATE match 0 rows (DbUpdateConcurrencyException).
        var user = new User
        {
            Id = 10,
            Email = "raced@helix.com",
            FullName = "Raced User",
            Status = UserStatus.Active,
            Role = UserRole.Student
        };
        var storedToken = new RefreshToken
        {
            Id = 5,
            UserId = user.Id,
            Token = "HASH:raced-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3),
            SessionExpiresAt = DateTimeOffset.UtcNow.AddDays(30),
            IsRevoked = false,
            User = user
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("A concurrent request already rotated this token."));

        _tokenServiceMock.Setup(s => s.GenerateRefreshToken()).Returns("loser-refresh-token");

        var handler = CreateHandler();
        var command = new RefreshSessionCommand("raced-token", "127.0.0.1", "TestAgent");

        // Act & Assert — the loser must not mint a second live session.
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Phiên đăng nhập đã bị thu hồi hoặc đã hết hiệu lực.", ex.Message);
    }
    [Fact]
    public async Task Handle_WhenSessionPastItsHardEnd_RejectsEvenIfTokenNotExpired()
    {
        // NEW-02: rotating on time must not extend a session forever.
        var now = new DateTimeOffset(2026, 11, 17, 8, 0, 0, TimeSpan.Zero);
        var user = new User { Id = 10, Email = "s@helix.com", Status = UserStatus.Active, Role = UserRole.Student };
        var storedToken = new RefreshToken
        {
            Id = 6, UserId = user.Id, Token = "HASH:old-session",
            ExpiresAt = now.AddDays(3), SessionExpiresAt = now.AddMinutes(-1), User = user
        };
        _contextMock.Setup(c => c.RefreshTokens).Returns(new List<RefreshToken> { storedToken }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            CreateHandler(now).Handle(new RefreshSessionCommand("old-session", null, null), CancellationToken.None));

        Assert.Equal("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", ex.Message);
        Assert.True(storedToken.IsRevoked);
        Assert.Equal("expired", storedToken.RevokedReason);
        _tokenServiceMock.Verify(t => t.GenerateRefreshToken(), Times.Never);
    }

    [Fact]
    public async Task Handle_Rotation_KeepsSessionEndAndNeverExpiresAfterIt()
    {
        var now = new DateTimeOffset(2026, 11, 17, 8, 0, 0, TimeSpan.Zero);
        var sessionEnd = now.AddDays(2); // closer than the 7-day sliding window
        var user = new User { Id = 10, Email = "s@helix.com", Status = UserStatus.Active, Role = UserRole.Student };
        var storedToken = new RefreshToken
        {
            Id = 7, UserId = user.Id, Token = "HASH:live", ExpiresAt = now.AddDays(1),
            SessionExpiresAt = sessionEnd, User = user
        };
        var tokens = new List<RefreshToken> { storedToken };
        var set = tokens.BuildMockDbSet();
        set.Setup(s => s.Add(It.IsAny<RefreshToken>())).Callback<RefreshToken>(tokens.Add);
        _contextMock.Setup(c => c.RefreshTokens).Returns(set.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _tokenServiceMock.Setup(t => t.GenerateRefreshToken()).Returns("next");

        var result = await CreateHandler(now).Handle(new RefreshSessionCommand("live", null, null), CancellationToken.None);

        var issued = tokens.Single(t => t.Token == "HASH:next");
        Assert.Equal(sessionEnd, issued.SessionExpiresAt);
        Assert.Equal(sessionEnd, issued.ExpiresAt);
        Assert.Equal(sessionEnd, result.RefreshTokenExpiresAt);
    }

    private static readonly DateTimeOffset RecoveryNow = new(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);

    private (RefreshToken Rotated, RefreshToken Successor, List<RefreshToken> Tokens) SetupLostResponse(
        TimeSpan sinceRotation, string? successorAgent = "Agent", bool successorRevoked = false)
    {
        var user = new User { Id = 10, Email = "s@helix.com", Status = UserStatus.Active, Role = UserRole.Student };
        var rotated = new RefreshToken
        {
            Id = 1, UserId = 10, Token = "HASH:lost", User = user,
            ExpiresAt = RecoveryNow.AddDays(1), SessionExpiresAt = RecoveryNow.AddDays(30),
            IsRevoked = true, RevokedReason = "rotated", RevokedAt = RecoveryNow - sinceRotation,
            ReplacedByToken = "HASH:successor"
        };
        var successor = new RefreshToken
        {
            Id = 2, UserId = 10, Token = "HASH:successor", User = user,
            ExpiresAt = RecoveryNow.AddDays(7), SessionExpiresAt = RecoveryNow.AddDays(30),
            IsRevoked = successorRevoked, RevokedReason = successorRevoked ? "rotated" : null,
            UserAgent = successorAgent
        };
        var tokens = new List<RefreshToken> { rotated, successor };
        var set = tokens.BuildMockDbSet();
        set.Setup(x => x.Add(It.IsAny<RefreshToken>())).Callback<RefreshToken>(tokens.Add);
        _contextMock.Setup(c => c.RefreshTokens).Returns(set.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _tokenServiceMock.Setup(t => t.GenerateRefreshToken()).Returns("recovered");
        _tokenServiceMock.Setup(t => t.GenerateAccessToken(10, user.Email, "Student", user.SecurityVersion)).Returns("access");
        return (rotated, successor, tokens);
    }

    [Fact]
    public async Task Handle_WhenRotatedTokenReplayedAfterLostResponse_RotatesUnusedSuccessor()
    {
        // Arrange - the rotation committed 2 minutes ago but the client never got the cookie.
        var (rotated, successor, tokens) = SetupLostResponse(TimeSpan.FromMinutes(2));

        // Act
        var result = await CreateHandler(RecoveryNow).Handle(
            new RefreshSessionCommand("lost", "127.0.0.1", "Agent"), CancellationToken.None);

        // Assert
        Assert.Equal("recovered", result.RefreshToken);
        Assert.Equal("access", result.AccessToken);
        Assert.True(successor.IsRevoked);
        Assert.Equal("rotated", successor.RevokedReason);
        Assert.Equal("HASH:recovered", successor.ReplacedByToken);
        Assert.Equal(RecoveryNow.AddDays(7), result.RefreshTokenExpiresAt);
        Assert.Equal(RecoveryNow.AddDays(30), tokens.Single(t => t.Token == "HASH:recovered").SessionExpiresAt);
        Assert.Equal("HASH:successor", rotated.ReplacedByToken);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Empty(_auditRows);
    }

    [Fact]
    public async Task Handle_WhenLostResponseRecoveryRaceLosesConcurrently_ThrowsUnauthorizedAccessException()
    {
        SetupLostResponse(TimeSpan.FromMinutes(2));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("rotated concurrently"));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => CreateHandler(RecoveryNow).Handle(
            new RefreshSessionCommand("lost", "127.0.0.1", "Agent"), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenLostResponseSuccessorAlreadyUsed_TreatsReplayAsCompromise()
    {
        SetupLostResponse(TimeSpan.FromMinutes(2), successorRevoked: true);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => CreateHandler(RecoveryNow).Handle(
            new RefreshSessionCommand("lost", "127.0.0.1", "Agent"), CancellationToken.None));

        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            10, "compromised", RecoveryNow, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal("Auth.RefreshTokenReuse", Assert.Single(_auditRows).Action);
    }

    [Fact]
    public async Task Handle_WhenLostResponseReplayComesFromDifferentUserAgent_TreatsReplayAsCompromise()
    {
        SetupLostResponse(TimeSpan.FromMinutes(2), successorAgent: "Agent");

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => CreateHandler(RecoveryNow).Handle(
            new RefreshSessionCommand("lost", "127.0.0.1", "OtherAgent"), CancellationToken.None));

        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            10, "compromised", RecoveryNow, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Single(_auditRows);
    }

    [Fact]
    public async Task Handle_WhenRotatedTokenReplayedAfterRecoveryWindow_TreatsReplayAsCompromise()
    {
        var (_, successor, _) = SetupLostResponse(TimeSpan.FromMinutes(11));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => CreateHandler(RecoveryNow).Handle(
            new RefreshSessionCommand("lost", "127.0.0.1", "Agent"), CancellationToken.None));

        Assert.False(successor.IsRevoked);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            10, "compromised", RecoveryNow, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Single(_auditRows);
        _realtimeMock.Verify(r => r.NotifySessionsRevokedAsync(10, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenAuditAndRealtimeFailDuringReuse_StillRefusesWithUnauthorized()
    {
        SetupLostResponse(TimeSpan.FromMinutes(11));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("audit store down"));
        _realtimeMock.Setup(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("hub down"));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => CreateHandler(RecoveryNow).Handle(
            new RefreshSessionCommand("lost", "127.0.0.1", "Agent"), CancellationToken.None));
    }
}
