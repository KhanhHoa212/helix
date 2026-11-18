using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.Login;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Auth;

public class LoginCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityServiceMock = new();
    private readonly Mock<ITokenService> _tokenServiceMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();

    public LoginCommandHandlerTests()
    {
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        // Default to the real clock; tests that assert exact timestamps set a fixed clock.
        _clockMock.Setup(c => c.UtcNow).Returns(() => DateTime.UtcNow);
    }

    private LoginCommandHandler CreateHandler()
    {
        return new LoginCommandHandler(
            _contextMock.Object,
            _identityServiceMock.Object,
            _tokenServiceMock.Object,
            _clockMock.Object,
            Mock.Of<ILogger<LoginCommandHandler>>());
    }

    private void SetupAtomicFailedLogin(User user)
    {
        DateTimeOffset? lockoutUntil = null;
        _contextMock
            .Setup(c => c.RegisterFailedLoginAttemptAsync(
                user.Id,
                LoginCommandHandler.MaxFailedAccessAttempts,
                It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(),
                It.IsAny<CancellationToken>()))
            .Callback<long, int, DateTimeOffset, DateTimeOffset, CancellationToken>(
                (_, _, until, _, _) => lockoutUntil = until)
            .ReturnsAsync(() =>
            {
                user.FailedLoginAttempts++;
                if (user.FailedLoginAttempts >= LoginCommandHandler.MaxFailedAccessAttempts)
                {
                    user.LockoutEnd = lockoutUntil;
                }

                return new FailedLoginAttemptState(user.FailedLoginAttempts, user.LockoutEnd);
            });
    }

    [Fact]
    public async Task Handle_WhenUserNotFound_SpendsDummyHashWorkAndThrowsGenericUnauthorizedAccessException()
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
        // BR-04: an unknown email must cost the same BCrypt work as a wrong password.
        _identityServiceMock.Verify(s => s.SimulatePasswordVerification("Password123!"), Times.Once);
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
        _identityServiceMock.Verify(s => s.SimulatePasswordVerification("Password123!"), Times.Once);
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
        SetupAtomicFailedLogin(user);

        var handler = CreateHandler();
        var command = new LoginCommand("victim@helix.com", "wrong-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        // Must return generic message, NOT "Your account is currently inactive."
        Assert.Equal("Invalid email or password.", ex.Message);
        Assert.Equal(1, user.FailedLoginAttempts);
    }

    [Fact]
    public async Task Handle_WhenPasswordInvalidForActiveUser_IncrementsFailedAttemptsAndThrowsGenericUnauthorizedAccessException()
    {
        // Arrange
        var user = new User
        {
            Id = 3,
            Email = "active@helix.com",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Coordinator,
            FailedLoginAttempts = 2
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "wrong-password"))
            .Returns(false);
        SetupAtomicFailedLogin(user);

        var handler = CreateHandler();
        var command = new LoginCommand("active@helix.com", "wrong-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Equal("Invalid email or password.", ex.Message);
        Assert.Equal(3, user.FailedLoginAttempts);
        Assert.Null(user.LockoutEnd);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenFailedAttemptsReachFive_LocksAccountFor30MinutesWithoutRevealingAccountState()
    {
        // Arrange — BR-01: 5 failed logins lock an account for 30 minutes.
        // BR-04: the response must stay generic — announcing a fresh lockout confirms the account exists.
        var now = new DateTime(2026, 1, 15, 10, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);

        var user = new User
        {
            Id = 4,
            Email = "brute-target@helix.com",
            PasswordHash = "target-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student,
            FailedLoginAttempts = 4
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("target-hash", "wrong-password"))
            .Returns(false);
        SetupAtomicFailedLogin(user);

        var handler = CreateHandler();
        var command = new LoginCommand("brute-target@helix.com", "wrong-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Equal("Invalid email or password.", ex.Message);
        Assert.Equal(5, user.FailedLoginAttempts);
        Assert.Equal(new DateTimeOffset(now).AddMinutes(30), user.LockoutEnd);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAccountIsCurrentlyLockedOut_RejectsGenericallyWithoutCheckingPassword()
    {
        // Arrange — User is locked until 20 minutes in the future.
        // BR-04: the lockout branch is reachable with a wrong password, so it must not
        // confirm the account exists.
        var user = new User
        {
            Id = 5,
            Email = "locked-user@helix.com",
            PasswordHash = "correct-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student,
            FailedLoginAttempts = 5,
            LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(20)
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);

        var handler = CreateHandler();
        var command = new LoginCommand("locked-user@helix.com", "correct-password");

        // Act & Assert
        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Equal("Invalid email or password.", ex.Message);

        // The real hash is never checked while locked, but the dummy check keeps the timing
        // identical to a wrong password (BR-04).
        _identityServiceMock.Verify(s => s.VerifyPassword(It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        _identityServiceMock.Verify(s => s.SimulatePasswordVerification("correct-password"), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenEmailHasDifferentCasing_FindsUserAndLogsIn()
    {
        // Arrange — emails are stored lowercased; clients may type any casing.
        var user = new User
        {
            Id = 7,
            Email = "mixed.case@helix.com",
            FullName = "Mixed Case",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student
        };
        var users = new List<User> { user }.BuildMockDbSet();
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(new List<RefreshToken>().BuildMockDbSet().Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "correct-password"))
            .Returns(true);
        _tokenServiceMock.Setup(s => s.GenerateAccessToken(user.Id, user.Email, "Student", user.SecurityVersion)).Returns("access");
        _tokenServiceMock.Setup(s => s.GenerateRefreshToken()).Returns("refresh");

        var handler = CreateHandler();
        var command = new LoginCommand("  Mixed.Case@Helix.com  ", "correct-password");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("mixed.case@helix.com", result.User.Email);
    }

    [Fact]
    public async Task Handle_WhenCredentialsValid_StoresClientIpAndUserAgentOnRefreshToken()
    {
        // Arrange — session forensics for the password login path (Google/refresh already set these).
        var user = new User
        {
            Id = 8,
            Email = "forensics@helix.com",
            FullName = "Forensics User",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student
        };
        var users = new List<User> { user }.BuildMockDbSet();
        RefreshToken? stored = null;
        var refreshTokensMock = new List<RefreshToken>().BuildMockDbSet();
        refreshTokensMock.Setup(s => s.Add(It.IsAny<RefreshToken>()))
            .Callback<RefreshToken>(rt => stored = rt);
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(refreshTokensMock.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "correct-password"))
            .Returns(true);
        _tokenServiceMock.Setup(s => s.GenerateRefreshToken()).Returns("refresh-token");

        var handler = CreateHandler();
        var command = new LoginCommand("forensics@helix.com", "correct-password", "203.0.113.7", "Mozilla/5.0 Test");

        // Act
        await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(stored);
        Assert.Equal("203.0.113.7", stored.IpAddress);
        Assert.Equal("Mozilla/5.0 Test", stored.UserAgent);
        Assert.NotEqual(default, stored.CreatedAt);
    }

    [Fact]
    public async Task Handle_WhenCredentialsValid_StampsTokenTimestampsFromInjectedClock()
    {
        // Arrange — token timestamps must come from IDateTimeService, not the wall clock.
        var now = new DateTime(2026, 5, 4, 9, 30, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);

        var user = new User
        {
            Id = 9,
            Email = "clock@helix.com",
            FullName = "Clock User",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student
        };
        var users = new List<User> { user }.BuildMockDbSet();
        RefreshToken? stored = null;
        var refreshTokensMock = new List<RefreshToken>().BuildMockDbSet();
        refreshTokensMock.Setup(s => s.Add(It.IsAny<RefreshToken>()))
            .Callback<RefreshToken>(rt => stored = rt);
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(refreshTokensMock.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "correct-password"))
            .Returns(true);
        _tokenServiceMock.Setup(s => s.GenerateRefreshToken()).Returns("refresh-token");

        var handler = CreateHandler();

        // Act
        var result = await handler.Handle(new LoginCommand("clock@helix.com", "correct-password"), CancellationToken.None);

        // Assert
        var expectedNow = new DateTimeOffset(now);
        Assert.NotNull(stored);
        Assert.Equal(expectedNow, stored.CreatedAt);
        Assert.Equal(expectedNow.AddDays(7), stored.ExpiresAt);
        Assert.Equal(expectedNow.AddDays(7), result.ExpiresAt);
    }

    [Fact]
    public async Task Handle_WhenLockoutExpired_AllowsSuccessfulLoginAndClearsLockoutState()
    {
        // Arrange — Lockout expired 5 minutes ago
        var user = new User
        {
            Id = 6,
            Email = "recovered@helix.com",
            FullName = "Recovered User",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student,
            FailedLoginAttempts = 5,
            LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(-5)
        };
        var users = new List<User> { user }.BuildMockDbSet();
        var refreshTokens = new List<RefreshToken>();
        var refreshTokensMock = refreshTokens.BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(refreshTokensMock.Object);

        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "correct-password"))
            .Returns(true);
        _tokenServiceMock
            .Setup(s => s.GenerateAccessToken(user.Id, user.Email, "Student", user.SecurityVersion))
            .Returns("access-token-123");
        _tokenServiceMock
            .Setup(s => s.GenerateRefreshToken())
            .Returns("refresh-token-456");

        var handler = CreateHandler();
        var command = new LoginCommand("recovered@helix.com", "correct-password");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Null(user.LockoutEnd);
        Assert.Equal(0, user.FailedLoginAttempts);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_WhenPasswordValidForInactiveUser_AnswersLikeAWrongPassword(UserStatus status)
    {
        // Arrange — BR-04: even with the correct password, the public answer must not reveal the
        // account state; the reason is only logged.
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
        Assert.Equal("Invalid email or password.", ex.Message);
        _tokenServiceMock.Verify(s => s.GenerateRefreshToken(), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenCredentialsValidAndActive_ResetsFailedAttemptsAndReturnsLoginResponse()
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
            AvatarUrl = "https://avatar.test/admin.png",
            FailedLoginAttempts = 3 // had previous failed attempts
        };
        var users = new List<User> { user }.BuildMockDbSet();
        var refreshTokens = new List<RefreshToken>();
        var refreshTokensMock = refreshTokens.BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(refreshTokensMock.Object);

        _identityServiceMock
            .Setup(s => s.VerifyPassword("admin-hash", "correct-admin-pass"))
            .Returns(true);

        _tokenServiceMock
            .Setup(s => s.GenerateAccessToken(user.Id, user.Email, "Admin", user.SecurityVersion))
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
        Assert.Equal(0, user.FailedLoginAttempts);
        Assert.Null(user.LockoutEnd);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCredentialsValid_StoresHashedRefreshTokenInsteadOfPlaintext()
    {
        // Arrange — a DB leak must not yield live sessions.
        var user = new User
        {
            Id = 6,
            Email = "hashcheck@helix.com",
            FullName = "Hash Check",
            PasswordHash = "valid-hash",
            Status = UserStatus.Active,
            Role = UserRole.Student
        };
        var users = new List<User> { user }.BuildMockDbSet();
        RefreshToken? stored = null;
        var refreshTokensMock = new List<RefreshToken>().BuildMockDbSet();
        refreshTokensMock.Setup(s => s.Add(It.IsAny<RefreshToken>()))
            .Callback<RefreshToken>(rt => stored = rt);
        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.RefreshTokens).Returns(refreshTokensMock.Object);
        _identityServiceMock
            .Setup(s => s.VerifyPassword("valid-hash", "correct-password"))
            .Returns(true);
        _tokenServiceMock
            .Setup(s => s.GenerateRefreshToken())
            .Returns("plaintext-refresh-token");
        _tokenServiceMock
            .Setup(s => s.HashRefreshToken("plaintext-refresh-token"))
            .Returns("HASHED-REFRESH-TOKEN");

        var handler = CreateHandler();
        var command = new LoginCommand("hashcheck@helix.com", "correct-password");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert — client still receives plaintext, DB only sees the hash.
        Assert.Equal("plaintext-refresh-token", result.RefreshToken);
        Assert.NotNull(stored);
        Assert.Equal("HASHED-REFRESH-TOKEN", stored.Token);
        Assert.NotEqual("plaintext-refresh-token", stored.Token);
    }
}
