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
        context.Setup(item => item.TryBindGoogleIdentityAsync(
                user.Id, "google-id", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(GoogleIdentityBindResult.Bound);

        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo("google-id", user.Email, user.FullName, null));

        var tokenService = new Mock<ITokenService>();
        tokenService.Setup(service => service.GenerateAccessToken(user.Id, user.Email, "Coordinator", user.SecurityVersion))
            .Returns("access-token");
        tokenService.Setup(service => service.GenerateRefreshToken()).Returns("refresh-token");
        tokenService.Setup(service => service.HashRefreshToken("refresh-token")).Returns("HASHED-refresh-token");
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object, CreateClock().Object,
            Mock.Of<ILogger<GoogleLoginCommandHandler>>(), Mock.Of<ICurrentUserService>());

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

    [Theory]
    [InlineData("/api/account/avatars/0123456789abcdef0123456789abcdef.png", "/api/account/avatars/0123456789abcdef0123456789abcdef.png")]
    [InlineData(null, "https://lh3.googleusercontent.com/a/new")]
    [InlineData("https://lh3.googleusercontent.com/a/old", "https://lh3.googleusercontent.com/a/new")]
    public async Task GoogleLogin_GooglePicture_NeverReplacesAnUploadedAvatar(string? storedAvatar, string expectedAvatar)
    {
        // Arrange
        var user = new User
        {
            Id = 11,
            Email = "mentor@example.com",
            FullName = "Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Active,
            GoogleId = "google-id",
            AvatarUrl = storedAvatar
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { user }).Object);
        context.SetupGet(item => item.RefreshTokens).Returns(MockDbSetFactory.Create(new List<RefreshToken>()).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo("google-id", user.Email, user.FullName, "https://lh3.googleusercontent.com/a/new"));
        var tokenService = new Mock<ITokenService>();
        tokenService.Setup(service => service.GenerateRefreshToken()).Returns("refresh-token");
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object, CreateClock().Object,
            Mock.Of<ILogger<GoogleLoginCommandHandler>>(), Mock.Of<ICurrentUserService>());

        // Act
        await handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None);

        // Assert
        Assert.Equal(expectedAvatar, user.AvatarUrl);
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
            Mock.Of<ILogger<GoogleLoginCommandHandler>>(), Mock.Of<ICurrentUserService>());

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
            Mock.Of<ILogger<GoogleLoginCommandHandler>>(), Mock.Of<ICurrentUserService>());

        var ex = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None));

        Assert.Equal(GoogleLoginCommandHandler.SignInUnavailableMessage, ex.Message);
        tokenService.Verify(service => service.GenerateRefreshToken(), Times.Never);
    }

    private static (GoogleLoginCommandHandler Handler, List<RefreshToken> Tokens) CreateBindingHandler(
        List<User> users, string googleSubject, string email,
        GoogleIdentityBindResult bindResult = GoogleIdentityBindResult.Bound)
    {
        var refreshTokens = new List<RefreshToken>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(item => item.RefreshTokens).Returns(MockDbSetFactory.Create(refreshTokens).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        context.Setup(item => item.TryBindGoogleIdentityAsync(
                It.IsAny<long>(), googleSubject, It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(bindResult);

        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo(googleSubject, email, "Name", null));

        var tokenService = new Mock<ITokenService>();
        tokenService.Setup(service => service.GenerateAccessToken(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int>()))
            .Returns("access-token");
        tokenService.Setup(service => service.GenerateRefreshToken()).Returns("refresh-token");
        tokenService.Setup(service => service.HashRefreshToken(It.IsAny<string>())).Returns("hashed");

        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object,
            CreateClock().Object, Mock.Of<ILogger<GoogleLoginCommandHandler>>(), Mock.Of<ICurrentUserService>());
        return (handler, refreshTokens);
    }

    [Fact]
    public async Task GoogleLogin_FirstSignIn_BindsGoogleSubject()
    {
        var user = new User { Id = 20, Email = "student@example.com", FullName = "S", Role = UserRole.Student, Status = UserStatus.Active };
        var (handler, tokens) = CreateBindingHandler(new List<User> { user }, "sub-1", user.Email);

        await handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None);

        Assert.Equal("sub-1", user.GoogleId);
        Assert.Single(tokens);
    }

    [Fact]
    public async Task GoogleLogin_SameSubjectAsLinked_SignsIn()
    {
        var user = new User { Id = 21, Email = "student@example.com", FullName = "S", Role = UserRole.Student, Status = UserStatus.Active, GoogleId = "sub-1" };
        var (handler, tokens) = CreateBindingHandler(new List<User> { user }, "sub-1", user.Email);

        var result = await handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None);

        Assert.Equal("access-token", result.AccessToken);
        Assert.Single(tokens);
    }

    [Fact]
    public async Task GoogleLogin_DifferentSubjectThanLinked_RejectsWithoutRelinking()
    {
        // A re-assigned Workspace address yields the same email but a different Google subject.
        var user = new User { Id = 22, Email = "student@example.com", FullName = "S", Role = UserRole.Student, Status = UserStatus.Active, GoogleId = "sub-original" };
        var (handler, tokens) = CreateBindingHandler(new List<User> { user }, "sub-new-person", user.Email);

        var error = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None));

        Assert.Equal(GoogleLoginCommandHandler.SignInUnavailableMessage, error.Message);
        Assert.Equal("sub-original", user.GoogleId);
        Assert.Empty(tokens);
    }

    [Fact]
    public async Task GoogleLogin_SubjectAlreadyLinkedToAnotherAccount_RejectsInsteadOfUniqueViolation()
    {
        var other = new User { Id = 23, Email = "old-address@example.com", FullName = "O", Role = UserRole.Student, Status = UserStatus.Active, GoogleId = "sub-1" };
        var user = new User { Id = 24, Email = "student@example.com", FullName = "S", Role = UserRole.Student, Status = UserStatus.Active };
        var (handler, tokens) = CreateBindingHandler(new List<User> { other, user }, "sub-1", user.Email,
            GoogleIdentityBindResult.IdentityBoundToAnotherAccount);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None));

        Assert.Null(user.GoogleId);
        Assert.Empty(tokens);
    }

    [Fact]
    public async Task GoogleLogin_ConcurrentFirstSignInWithAnotherSubjectWon_RejectsWithoutSession()
    {
        // AUTH-01: two first sign-ins race; the conditional UPDATE lets only one subject bind.
        var user = new User { Id = 25, Email = "student@example.com", FullName = "S", Role = UserRole.Student, Status = UserStatus.Active };
        var (handler, tokens) = CreateBindingHandler(new List<User> { user }, "sub-late", user.Email,
            GoogleIdentityBindResult.AccountBoundToAnotherIdentity);

        var error = await Assert.ThrowsAsync<UnauthorizedAccessException>(
            () => handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None));

        Assert.Equal(GoogleLoginCommandHandler.SignInUnavailableMessage, error.Message);
        Assert.Null(user.GoogleId);
        Assert.Empty(tokens);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task GoogleLogin_WhenSignInSucceeds_WritesLoginSucceededAuditAndSurvivesAuditFailure(bool auditSaveFails)
    {
        // Arrange
        var user = new User
        {
            Id = 21, Email = "audit@example.com", FullName = "Audit", Role = UserRole.Mentor, Status = UserStatus.Active
        };
        var auditRows = new List<AuditLog>();
        var auditSet = MockDbSetFactory.Create(auditRows);
        auditSet.Setup(s => s.Add(It.IsAny<AuditLog>())).Callback<AuditLog>(auditRows.Add).Returns((AuditLog _) => null!);
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { user }).Object);
        context.SetupGet(item => item.RefreshTokens).Returns(MockDbSetFactory.Create(new List<RefreshToken>()).Object);
        context.SetupGet(item => item.AuditLogs).Returns(auditSet.Object);
        var saves = 0;
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                saves++;
                // The first save stores the session; the second one is the audit row.
                if (auditSaveFails && saves == 2) throw new InvalidOperationException("audit store down");
                return 1;
            });
        context.Setup(item => item.TryBindGoogleIdentityAsync(
                user.Id, "google-id", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(GoogleIdentityBindResult.Bound);
        var googleAuth = new Mock<IGoogleAuthService>();
        googleAuth.Setup(service => service.ValidateIdTokenAsync("credential", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleUserInfo("google-id", user.Email, user.FullName, null));
        var tokenService = new Mock<ITokenService>();
        tokenService.Setup(service => service.GenerateAccessToken(user.Id, user.Email, "Mentor", user.SecurityVersion))
            .Returns("access-token");
        tokenService.Setup(service => service.GenerateRefreshToken()).Returns("refresh-token");
        tokenService.Setup(service => service.HashRefreshToken("refresh-token")).Returns("HASHED");
        var handler = new GoogleLoginCommandHandler(context.Object, googleAuth.Object, tokenService.Object, CreateClock().Object,
            Mock.Of<ILogger<GoogleLoginCommandHandler>>(), Mock.Of<ICurrentUserService>());

        // Act
        var result = await handler.Handle(new GoogleLoginCommand("credential"), CancellationToken.None);

        // Assert - the sign-in is audited and an audit failure never fails it.
        Assert.Equal("access-token", result.AccessToken);
        var row = Assert.Single(auditRows);
        Assert.Equal("Auth.LoginSucceeded", row.Action);
        Assert.Equal("21", row.EntityId);
        Assert.Contains("Google", row.Details);
    }
}
