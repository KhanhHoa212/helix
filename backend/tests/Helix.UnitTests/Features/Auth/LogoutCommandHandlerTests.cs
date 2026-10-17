using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.Logout;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class LogoutCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ITokenService> _tokenServiceMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();

    public LogoutCommandHandlerTests()
    {
        // Default to the real clock; tests that assert exact timestamps set a fixed clock.
        _clockMock.Setup(c => c.UtcNow).Returns(() => DateTime.UtcNow);
    }

    private LogoutCommandHandler CreateHandler()
    {
        _tokenServiceMock.Setup(s => s.HashRefreshToken(It.IsAny<string>()))
            .Returns((string token) => "HASH:" + token);
        return new LogoutCommandHandler(_contextMock.Object, _tokenServiceMock.Object, _clockMock.Object);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task Handle_WhenTokenIsEmpty_ReturnsTrueWithoutTouchingDatabase(string? token)
    {
        // Act
        var result = await CreateHandler().Handle(new LogoutCommand(token!), CancellationToken.None);

        // Assert — logout is idempotent; nothing to revoke.
        Assert.True(result);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenActiveTokenExists_RevokesItByHashWithLogoutReason()
    {
        // Arrange — DB holds only the hash, request carries plaintext.
        // Deterministic clock: RevokedAt must come from IDateTimeService.
        var now = new DateTime(2026, 3, 12, 8, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);

        var storedToken = new RefreshToken
        {
            Id = 1,
            UserId = 10,
            Token = "HASH:live-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3),
            IsRevoked = false
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("live-token"), CancellationToken.None);

        // Assert
        Assert.True(result);
        Assert.True(storedToken.IsRevoked);
        Assert.Equal("logout", storedToken.RevokedReason);
        Assert.Equal(new DateTimeOffset(now), storedToken.RevokedAt);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenTokenNotFound_ReturnsTrueWithoutSaving()
    {
        // Arrange
        var tokens = new List<RefreshToken>().BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("unknown-token"), CancellationToken.None);

        // Assert
        Assert.True(result);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTokenAlreadyRevoked_ReturnsTrueWithoutSaving()
    {
        // Arrange
        var storedToken = new RefreshToken
        {
            Id = 2,
            UserId = 10,
            Token = "HASH:old-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3),
            IsRevoked = true,
            RevokedReason = "rotated"
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("old-token"), CancellationToken.None);

        // Assert — reason preserved, no redundant write.
        Assert.True(result);
        Assert.Equal("rotated", storedToken.RevokedReason);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenConcurrentRevocationWins_ReturnsTrueIdempotently()
    {
        // Arrange — a concurrent refresh/logout already revoked this token; the concurrency
        // token makes the loser's UPDATE conflict. Logout must stay idempotent.
        var storedToken = new RefreshToken
        {
            Id = 3,
            UserId = 10,
            Token = "HASH:raced-logout-token",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3),
            IsRevoked = false
        };
        var tokens = new List<RefreshToken> { storedToken }.BuildMockDbSet();
        _contextMock.Setup(c => c.RefreshTokens).Returns(tokens.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("A concurrent request already revoked this token."));

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("raced-logout-token"), CancellationToken.None);

        // Assert
        Assert.True(result);
    }
}
