using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Auth.Commands.GoogleLogin;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class GoogleLoginCommandHandlerTests
{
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
        tokenService.Setup(service => service.GenerateAccessToken(user.Id, user.Email, "Coordinator"))
            .Returns("access-token");
        tokenService.Setup(service => service.GenerateRefreshToken()).Returns("refresh-token");
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object);

        // Act
        var result = await handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None);

        // Assert
        Assert.Equal("access-token", result.AccessToken);
        tokenService.Verify(
            service => service.GenerateAccessToken(user.Id, user.Email, "Coordinator"),
            Times.Once);
    }
}
