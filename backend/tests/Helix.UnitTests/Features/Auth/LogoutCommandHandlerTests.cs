using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.Logout;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class LogoutCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ITokenService> _tokenServiceMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();

    public LogoutCommandHandlerTests()
    {
        _clockMock.Setup(c => c.UtcNow).Returns(() => DateTime.UtcNow);
        _contextMock
            .Setup(c => c.RevokeRefreshTokenChainAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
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
        _contextMock.Verify(
            c => c.RevokeRefreshTokenChainAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTokenIsPresent_RevokesChainByHashWithLogoutReasonAndClock()
    {
        // Arrange — DB stores hashes; the request carries plaintext. The fixed clock
        // proves RevokedAt comes from IDateTimeService.
        var now = new DateTime(2026, 3, 12, 8, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("live-token"), CancellationToken.None);

        // Assert
        Assert.True(result);
        _contextMock.Verify(
            c => c.RevokeRefreshTokenChainAsync(
                "HASH:live-token", "logout", new DateTimeOffset(now), CancellationToken.None),
            Times.Once);
    }

    [Fact]
    public async Task Handle_WhenTokenWasAlreadyRotated_StillRevokesSuccessorChain()
    {
        // Arrange — logout can arrive after a concurrent refresh replaced the cookie.
        // Revoking only the presented token would leave the successor session alive.
        var now = new DateTime(2026, 3, 12, 8, 30, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("rotated-token"), CancellationToken.None);

        // Assert — the set-based chain revocation is always attempted, even when the
        // presented token is revoked; the SQL follows replaced_by_token.
        Assert.True(result);
        _contextMock.Verify(
            c => c.RevokeRefreshTokenChainAsync(
                "HASH:rotated-token", "logout", new DateTimeOffset(now), CancellationToken.None),
            Times.Once);
    }

    [Fact]
    public async Task Handle_WhenTokenIsUnknown_ReturnsTrueIdempotently()
    {
        // Arrange — the recursive UPDATE matches no rows for an unknown hash.
        _contextMock
            .Setup(c => c.RevokeRefreshTokenChainAsync(
                "HASH:unknown-token", "logout", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(0);

        // Act
        var result = await CreateHandler().Handle(new LogoutCommand("unknown-token"), CancellationToken.None);

        // Assert
        Assert.True(result);
        _contextMock.Verify(
            c => c.RevokeRefreshTokenChainAsync(
                "HASH:unknown-token", "logout", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()),
            Times.Once);
    }
}
