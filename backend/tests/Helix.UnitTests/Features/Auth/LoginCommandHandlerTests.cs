using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Auth.Commands.Login;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class LoginCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityServiceMock = new();
    private readonly Mock<ITokenService> _tokenServiceMock = new();

    private LoginCommandHandler CreateHandler()
    {
        return new LoginCommandHandler(
            _contextMock.Object,
            _identityServiceMock.Object,
            _tokenServiceMock.Object);
    }

    [Fact]
    public async Task Handle_WhenUserNotFound_ThrowsGenericUnauthorizedAccessException()
    {
        // Arrange
        var users = new List<User>().BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);

        var handler = CreateHandler();
        var command = new LoginCommand("unknown@helix.com", "Password123!");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Invalid email or password.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenUserHasEmptyPasswordHash_ThrowsGenericUnauthorizedAccessException()
    {
        // Arrange
        var user = new User
        {
            Id = 1,
            Email = "google-only@helix.com",
            PasswordHash = null,
            Status = UserStatus.Active,
            Role = UserRole.Student
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);

        var handler = CreateHandler();
        var command = new LoginCommand("google-only@helix.com", "Password123!");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Invalid email or password.", ex.Message);
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_WhenPasswordInvalidForInactiveUser_ThrowsGenericUnauthorizedAccessException_DoesNotLeakStatus(UserStatus status)
    {
        // Arrange — BR-04 requirement: When password is wrong, system MUST NEVER leak whether
        // the email exists or whether the account is inactive/pending.
        var user = new User
        {
            Id = 2,
            Email = "victim@helix.com",
            PasswordHash = "valid-hash",
            Status = status,
            Role = UserRole.Mentor
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "wrong-password"))
            .Returns(false);

        var handler = CreateHandler();
        var command = new LoginCommand("victim@helix.com", "wrong-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        // Must return generic message, NOT "Your account is currently inactive."
        Assert.Equal("Invalid email or password.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenPasswordInvalidForActiveUser_ThrowsGenericUnauthorizedAccessException()
    {
        // Arrange
        var user = new User
        {
            Id = 3,
            Email = "active@helix.com",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Coordinator
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "wrong-password"))
            .Returns(false);

        var handler = CreateHandler();
        var command = new LoginCommand("active@helix.com", "wrong-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Invalid email or password.", ex.Message);
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_WhenPasswordValidForInactiveUser_ThrowsAccountInactiveException(UserStatus status)
    {
        // Arrange — When the legitimate user provides the correct password, it is safe to inform them
        // that their account is not active.
        var user = new User
        {
            Id = 4,
            Email = "inactive-owner@helix.com",
            PasswordHash = "valid-hash",
            Status = status,
            Role = UserRole.Student
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "correct-password"))
            .Returns(true);

        var handler = CreateHandler();
        var command = new LoginCommand("inactive-owner@helix.com", "correct-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Your account is currently inactive.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenCredentialsValidAndActive_ReturnsLoginResponse()
    {
        // Arrange
        var user = new User
        {
            Id = 5,
            Email = "admin@helix.com",
            FullName = "Admin User",
            PasswordHash = "admin-hash",
            Status = UserStatus.Active,
            Role = UserRole.Admin,
            AvatarUrl = "https://avatar.test/admin.png"
        };
        var users = new List<User> { user }.BuildMockDbSet();
        var refreshTokens = new List<RefreshToken>();
        var refreshTokensMock = refreshTokens.BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(refreshTokensMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        _identityServiceMock
            .Setup(s => s.VerifyPassword("admin-hash", "correct-admin-pass"))
            .Returns(true);

        _tokenServiceMock
            .Setup(s => s.GenerateAccessToken(user.Id, user.Email, "Admin"))
            .Returns("access-token-admin-123");
        _tokenServiceMock
            .Setup(s => s.GenerateRefreshToken())
            .Returns("refresh-token-admin-456");

        var handler = CreateHandler();
        var command = new LoginCommand("admin@helix.com", "correct-admin-pass");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("access-token-admin-123", result.AccessToken);
        Assert.Equal("refresh-token-admin-456", result.RefreshToken);
        Assert.Equal("admin@helix.com", result.User.Email);
        Assert.Equal("Admin", result.User.Role);
        Assert.Equal("Active", result.User.Status);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
