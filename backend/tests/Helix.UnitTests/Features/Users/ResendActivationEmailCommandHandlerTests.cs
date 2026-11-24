using Helix.UnitTests.TestSupport;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.ResendActivationEmail;
using Helix.Application.Features.Users;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Users;

public class ResendActivationEmailCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IEmailService> _emailMock = new();
    private readonly Mock<IAppUrlService> _urlMock = new();

    public ResendActivationEmailCommandHandlerTests()
    {
        _urlMock
            .Setup(u => u.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"http://localhost:5173/auth/setup-password?token={token}");
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>().BuildMockDbSet().Object);
    }

    [Fact]
    public async Task Handle_WithPendingUser_GeneratesNewTokenAndSendsEmail()
    {
        // Arrange
        var auditLog = new AuditLog();
        var auditScope = new AuditScope { Current = auditLog };
        var handler = new ResendActivationEmailCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            auditScope,
            _urlMock.Object,
            Mock.Of<ILogger<ResendActivationEmailCommandHandler>>());

        var user = new User
        {
            Id = 42,
            FullName = "Nguyen Van Pending",
            Email = "pending@helix.local",
            Role = UserRole.Student,
            Status = UserStatus.Pending,
            ActivationToken = "old_token_123",
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(-1) // Expired
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new ResendActivationEmailCommand(42);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(42, result.UserId);
        Assert.Equal("pending@helix.local", result.Email);
        Assert.True(result.EmailSent);
        Assert.NotEqual("old_token_123", user.ActivationToken);
        Assert.NotNull(user.ActivationToken);
        Assert.True(user.ActivationTokenExpiresAt > DateTimeOffset.UtcNow.AddHours(71));
        Assert.NotNull(user.ActivationToken);
        Assert.True(user.ActivationTokenExpiresAt > DateTimeOffset.UtcNow.AddHours(71));

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _emailMock.Verify(e => e.SendEmailAsync(
            "pending@helix.local",
            It.IsAny<string>(),
            It.Is<string>(body => OneTimeTokenAssert.Carries(user.ActivationToken, body)),
            It.IsAny<CancellationToken>()), Times.Once);

        Assert.Equal("42", auditLog.EntityId);
        Assert.NotNull(auditLog.Details);
        Assert.Contains("Resend activation email", auditLog.Details);
        Assert.Contains("pending@helix.local", auditLog.Details);
    }

    private ResendActivationEmailCommandHandler CreateHandler() => new(
        _contextMock.Object,
        _emailMock.Object,
        Mock.Of<IAuditScope>(),
        _urlMock.Object,
        Mock.Of<ILogger<ResendActivationEmailCommandHandler>>());

    private static User PendingUserWithTokenIssuedAgo(TimeSpan age) => new()
    {
        Id = 43,
        FullName = "Nguyen Van Recent",
        Email = "recent@helix.local",
        Role = UserRole.Student,
        Status = UserStatus.Pending,
        ActivationToken = "current_token",
        // Every issuer grants 72 hours, so the issue time is expiry minus 72 hours.
        ActivationTokenExpiresAt = DateTimeOffset.UtcNow.Subtract(age).AddHours(72),
    };

    [Fact]
    public async Task Handle_WhenTokenIssuedWithinCooldown_ThrowsConflictAndKeepsCurrentToken()
    {
        // Arrange
        var user = PendingUserWithTokenIssuedAgo(TimeSpan.FromSeconds(10));
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(
            () => CreateHandler().Handle(new ResendActivationEmailCommand(43), CancellationToken.None));

        // Assert
        Assert.Contains("sent moments ago", ex.Message);
        Assert.Equal(UserConflictCodes.ActivationRecentlySent, ex.Code);
        Assert.Equal("current_token", user.ActivationToken);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _emailMock.Verify(e => e.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(ImportBatchStatus.Pending, ImportRowReviewStatus.Pending)]
    [InlineData(ImportBatchStatus.Approved, ImportRowReviewStatus.Rejected)]
    [InlineData(ImportBatchStatus.Rejected, ImportRowReviewStatus.Rejected)]
    [InlineData(ImportBatchStatus.Cancelled, ImportRowReviewStatus.Skipped)]
    public async Task Handle_WhenAccountCreatedByUnacceptedImportRow_ThrowsConflictAndKeepsToken(
        ImportBatchStatus batchStatus, ImportRowReviewStatus rowStatus)
    {
        // Arrange
        var user = PendingUserWithTokenIssuedAgo(TimeSpan.FromDays(1));
        user.Id = 44;
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new()
            {
                Id = 1,
                CreatedUserId = 44,
                ReviewStatus = rowStatus,
                ImportBatch = new ImportBatch { Status = batchStatus },
            },
        }.BuildMockDbSet().Object);

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(
            () => CreateHandler().Handle(new ResendActivationEmailCommand(44), CancellationToken.None));

        // Assert
        Assert.Equal(UserConflictCodes.ActivationImportUnreviewed, ex.Code);
        Assert.Equal("current_token", user.ActivationToken);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _emailMock.Verify(e => e.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAccountCreatedByAcceptedImportRow_IssuesNewToken()
    {
        // Arrange
        var user = PendingUserWithTokenIssuedAgo(TimeSpan.FromDays(1));
        user.Id = 44;
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new()
            {
                Id = 1,
                CreatedUserId = 44,
                ReviewStatus = ImportRowReviewStatus.Accepted,
                ImportBatch = new ImportBatch { Status = ImportBatchStatus.Approved },
            },
        }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        // Act
        var result = await CreateHandler().Handle(new ResendActivationEmailCommand(44), CancellationToken.None);

        // Assert
        Assert.True(result.EmailSent);
        Assert.NotEqual("current_token", user.ActivationToken);
    }

    [Fact]
    public async Task Handle_WhenAccountOnlyMatchedByUnacceptedImportRow_StillResends()
    {
        // Arrange: a re-imported existing account (MatchedUserId) is not an import-created account.
        var user = PendingUserWithTokenIssuedAgo(TimeSpan.FromDays(1));
        user.Id = 44;
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new()
            {
                Id = 1,
                MatchedUserId = 44,
                ReviewStatus = ImportRowReviewStatus.Pending,
                ImportBatch = new ImportBatch { Status = ImportBatchStatus.Pending },
            },
        }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        // Act
        var result = await CreateHandler().Handle(new ResendActivationEmailCommand(44), CancellationToken.None);

        // Assert
        Assert.True(result.EmailSent);
        Assert.NotEqual("current_token", user.ActivationToken);
    }

    [Fact]
    public async Task Handle_WhenCooldownElapsed_IssuesNewToken()
    {
        // Arrange
        var user = PendingUserWithTokenIssuedAgo(
            ResendActivationEmailCommandHandler.ResendCooldown + TimeSpan.FromSeconds(5));
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        // Act
        var result = await CreateHandler().Handle(new ResendActivationEmailCommand(43), CancellationToken.None);

        // Assert
        Assert.True(result.EmailSent);
        Assert.NotEqual("current_token", user.ActivationToken);
    }

    [Fact]
    public async Task Handle_WhenUserNotFound_ThrowsNotFoundException()
    {
        // Arrange
        var handler = new ResendActivationEmailCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            _urlMock.Object,
            Mock.Of<ILogger<ResendActivationEmailCommandHandler>>());

        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);

        var command = new ResendActivationEmailCommand(999);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenUserAlreadyActive_ThrowsConflictException()
    {
        // Arrange
        var handler = new ResendActivationEmailCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            _urlMock.Object,
            Mock.Of<ILogger<ResendActivationEmailCommandHandler>>());

        var user = new User
        {
            Id = 10,
            Email = "active@helix.local",
            Status = UserStatus.Active
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);

        var command = new ResendActivationEmailCommand(10);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("Only pending users", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenUserInactive_ThrowsConflictException()
    {
        // Arrange
        var handler = new ResendActivationEmailCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            _urlMock.Object,
            Mock.Of<ILogger<ResendActivationEmailCommandHandler>>());

        var user = new User
        {
            Id = 11,
            Email = "inactive@helix.local",
            Status = UserStatus.Inactive
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);

        var command = new ResendActivationEmailCommand(11);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("Only pending users", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenEmailServiceFails_DoesNotThrow()
    {
        // Arrange
        var handler = new ResendActivationEmailCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            _urlMock.Object,
            Mock.Of<ILogger<ResendActivationEmailCommandHandler>>());

        var user = new User
        {
            Id = 42,
            FullName = "Nguyen Van Pending",
            Email = "pending@helix.local",
            Status = UserStatus.Pending
        };

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _emailMock
            .Setup(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Exception("SMTP connection refused"));

        var command = new ResendActivationEmailCommand(42);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert: Success returned even though email dispatch failed (best-effort)
        Assert.Equal(42, result.UserId);
        Assert.Equal("pending@helix.local", result.Email);
        Assert.False(result.EmailSent);
    }
}
