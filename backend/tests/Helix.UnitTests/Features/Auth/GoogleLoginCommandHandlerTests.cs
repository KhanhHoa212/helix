using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.GoogleLogin;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class GoogleLoginCommandHandlerTests
{
    private static Mock<IDateTimeService> CreateClock(DateTime? utcNow = null)
    {
        var clock = new Mock<IDateTimeService>();
        clock.Setup(service => service.UtcNow).Returns(utcNow ?? DateTime.UtcNow);
        return clock;
    }

    [Fact]
    public async Task GoogleLogin_WhenCoordinatorIsAuthorized_UsesCanonicalRoleInAccessToken()
    {
        // Arrange
        var user = new User
        {
            Id = 7,
            Email = "coordinator@example.com",
            FullName = "Coordinator",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        var users = new List<User> { user };
        var refreshTokens = new List<RefreshToken>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(item => item.RefreshTokens).Returns(MockDbSetFactory.Create(refreshTokens).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo("google-id", user.Email, user.FullName, null));

        var tokenService = new Mock<ITokenService>();
        tokenService.Setup(service => service.GenerateAccessToken(user.Id, user.Email, "Coordinator", user.SecurityVersion))
            .Returns("access-token");
        tokenService.Setup(service => service.GenerateRefreshToken()).Returns("refresh-token");
        tokenService.Setup(service => service.HashRefreshToken("refresh-token")).Returns("HASHED-refresh-token");
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object, CreateClock().Object,
            Mock.Of<ILogger<GoogleLoginCommandHandler>>());

        // Act
        var result = await handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None);

        // Assert
        Assert.Equal("access-token", result.AccessToken);
        Assert.Equal("refresh-token", result.RefreshToken);
        var stored = Assert.Single(refreshTokens);
        Assert.Equal("HASHED-refresh-token", stored.Token);
        tokenService.Verify(
            service => service.GenerateAccessToken(user.Id, user.Email, "Coordinator", user.SecurityVersion),
            Times.Once);
    }

    [Fact]
    public async Task GoogleLogin_WhenAccountIsLockedOut_ThrowsUnauthorizedAccessException()
    {
        // Arrange — deterministic clock so the remaining-minutes message is exact.
        var now = new DateTime(2026, 2, 20, 14, 0, 0, DateTimeKind.Utc);
        var user = new User
        {
            Id = 8,
            Email = "locked@example.com",
            FullName = "Locked User",
            Role = UserRole.Student,
            Status = UserStatus.Active,
            FailedLoginAttempts = 5,
            LockoutEnd = new DateTimeOffset(now).AddMinutes(25)
        };
        var users = new List<User> { user };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);

        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo("google-id", user.Email, user.FullName, null));

        var tokenService = new Mock<ITokenService>();
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object, CreateClock(now).Object,
            Mock.Of<ILogger<GoogleLoginCommandHandler>>());

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None));
        // BR-04: a locked account gets the same answer as any account that cannot sign in.
        Assert.Equal(GoogleLoginCommandHandler.SignInUnavailableMessage, ex.Message);
        tokenService.Verify(service => service.GenerateAccessToken(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int>()), Times.Never);
    }
    [Theory]
    [InlineData(null)]                 // not provisioned
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task GoogleLogin_WhenAccountCannotSignIn_GivesOneAnswerForEveryReason(UserStatus? status)
    {
        var users = status is null
            ? new List<User>()
            : new List<User> { new() { Id = 9, Email = "someone@example.com", FullName = "S", Role = UserRole.Student, Status = status.Value } };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo("google-id", "someone@example.com", "S", null));
        var tokenService = new Mock<ITokenService>();
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object, CreateClock().Object,
            Mock.Of<ILogger<GoogleLoginCommandHandler>>());

        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None));

        Assert.Equal(GoogleLoginCommandHandler.SignInUnavailableMessage, ex.Message);
        tokenService.Verify(service => service.GenerateRefreshToken(), Times.Never);
    }
}
