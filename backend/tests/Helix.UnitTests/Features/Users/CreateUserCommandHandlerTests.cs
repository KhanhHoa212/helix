using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.CreateUser;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class CreateUserCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityMock = new();
    private readonly Mock<IEmailService> _emailMock = new();
    private readonly CreateUserCommandHandler _handler;

    public CreateUserCommandHandlerTests()
    {
        _handler = new CreateUserCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            Mock.Of<ILogger<CreateUserCommandHandler>>());
    }

    [Fact]
    public async Task Handle_WithValidCommand_CreatesActiveUserWithHashedPassword()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword("Secret@123")).Returns("HASHED");

        var command = new CreateUserCommand("New Mentor", "New.Mentor@helix.com", "Secret@123", UserRole.Mentor);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("new.mentor@helix.com", result.Email);
        Assert.Equal(UserRole.Mentor, result.Role);
        Assert.Equal(UserStatus.Active, result.Status);
        _identityMock.Verify(i => i.HashPassword("Secret@123"), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenEmailAlreadyRegistered_ThrowsConflictException()
    {
        // Arrange
        var users = new List<User>
        {
            new() { Id = 1, Email = "taken@helix.com", Role = UserRole.Student, Status = UserStatus.Active }
        };
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);

        var command = new CreateUserCommand("Someone", "TAKEN@helix.com", "Secret@123", UserRole.Student);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            _handler.Handle(command, CancellationToken.None));
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserCreated_BackfillsAuditEntityIdAndDetails()
    {
        // Arrange — simulate DB identity assignment like real EF Core does on INSERT.
        var usersSetMock = new List<User>().BuildMockDbSet();
        usersSetMock.Setup(s => s.Add(It.IsAny<User>())).Callback<User>(u => u.Id = 99);
        _contextMock.Setup(c => c.Users).Returns(usersSetMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");
        var scope = new AuditScope { Current = new AuditLog() };
        var handler = new CreateUserCommandHandler(
            _contextMock.Object, _identityMock.Object, _emailMock.Object, scope, Mock.Of<ILogger<CreateUserCommandHandler>>());

        // Act
        var result = await handler.Handle(
            new CreateUserCommand("Audit Target", "target@helix.com", "Secret@123", UserRole.Student, "0123"),
            CancellationToken.None);

        // Assert
        Assert.Equal(99, result.Id);
        Assert.Equal("99", scope.Current.EntityId);
        Assert.Contains("Email: target@helix.com", scope.Current.Details);
        Assert.Contains("Role: Student", scope.Current.Details);
        Assert.DoesNotContain("Secret@123", scope.Current.Details);
    }

    [Fact]
    public async Task Handle_WhenUserCreated_SendsAccountEmailToNewAddress()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");

        // Act
        var result = await _handler.Handle(
            new CreateUserCommand("New Mentor", "New.Mentor@helix.com", "Secret@123", UserRole.Mentor),
            CancellationToken.None);

        // Assert — normalized lowercase recipient, never the password.
        _emailMock.Verify(e => e.SendEmailAsync(
            "new.mentor@helix.com",
            It.Is<string>(s => !string.IsNullOrWhiteSpace(s)),
            It.Is<string>(b => b.Contains("New Mentor") && !b.Contains("Secret@123")),
            It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal("new.mentor@helix.com", result.Email);
    }

    [Fact]
    public async Task Handle_WhenWelcomeEmailFails_StillReturnsCreatedUser()
    {
        // Arrange — SMTP down must not fail account creation.
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");
        _emailMock.Setup(e => e.SendEmailAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("smtp down"));

        // Act
        var result = await _handler.Handle(
            new CreateUserCommand("Resilient Mail", "mail.ok@helix.com", "Secret@123", UserRole.Student),
            CancellationToken.None);

        // Assert
        Assert.Equal("mail.ok@helix.com", result.Email);
        Assert.Equal(UserStatus.Active, result.Status);
    }

    [Fact]
    public async Task Handle_WhenAuditEnrichmentSaveFails_StillReturnsCreatedUser()
    {
        // Arrange — first save (INSERT) succeeds, second save (audit backfill) blows up.
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.SetupSequence(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1)
            .ThrowsAsync(new InvalidOperationException("audit store down"));
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");
        var handler = new CreateUserCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _emailMock.Object,
            new AuditScope { Current = new AuditLog() },
            Mock.Of<ILogger<CreateUserCommandHandler>>());

        // Act
        var result = await handler.Handle(
            new CreateUserCommand("Resilient", "resilient@helix.com", "Secret@123", UserRole.Mentor),
            CancellationToken.None);

        // Assert — business result survives a failing audit backfill.
        Assert.Equal("resilient@helix.com", result.Email);
    }

    [Fact]
    public async Task Handle_WithoutPassword_CreatesPendingUserWithActivationTokenAndSendsActivationEmail()
    {
        // Arrange
        User? createdUser = null;
        var usersMock = new List<User>().BuildMockDbSet();
        usersMock.Setup(u => u.Add(It.IsAny<User>())).Callback<User>(u => createdUser = u);

        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var urlMock = new Mock<IAppUrlService>();
        urlMock.Setup(u => u.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"https://app.helix.edu.vn/auth/setup-password?token={token}");

        var handler = new CreateUserCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            Mock.Of<ILogger<CreateUserCommandHandler>>(),
            urlMock.Object);

        var command = new CreateUserCommand("Invite User", "invite@helix.com", null, UserRole.Coordinator);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(createdUser);
        Assert.Equal(UserStatus.Pending, result.Status);
        Assert.Equal(UserStatus.Pending, createdUser.Status);
        Assert.False(string.IsNullOrWhiteSpace(createdUser.ActivationToken));
        Assert.NotNull(createdUser.ActivationTokenExpiresAt);
        Assert.True(createdUser.ActivationTokenExpiresAt > DateTimeOffset.UtcNow.AddHours(70));

        _emailMock.Verify(e => e.SendEmailAsync(
            "invite@helix.com",
            It.Is<string>(s => s.Contains("Kích hoạt tài khoản")),
            It.Is<string>(b => b.Contains("setup-password?token=") && b.Contains("Coordinator")),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithOutboxProcessor_QueuesOutboxEmailJobAndTriggersProcessor()
    {
        // Arrange
        var usersMock = new List<User>().BuildMockDbSet();
        var outboxJobs = new List<OutboxEmailJob>();
        var outboxJobsMock = outboxJobs.BuildMockDbSet();
        outboxJobsMock.Setup(d => d.Add(It.IsAny<OutboxEmailJob>())).Callback<OutboxEmailJob>(j => outboxJobs.Add(j));

        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.OutboxEmailJobs).Returns(outboxJobsMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var outboxProcessorMock = new Mock<IOutboxEmailProcessor>();
        var handler = new CreateUserCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _emailMock.Object,
            Mock.Of<IAuditScope>(),
            Mock.Of<ILogger<CreateUserCommandHandler>>(),
            null,
            outboxProcessorMock.Object);

        var command = new CreateUserCommand("Outbox Target", "outbox@helix.com", "Password@123", UserRole.Student);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Active, result.Status);
        var job = Assert.Single(outboxJobs);
        Assert.Equal("outbox@helix.com", job.ToEmail);
        Assert.Equal(OutboxEmailStatus.Pending, job.Status);
        outboxProcessorMock.Verify(p => p.Trigger(), Times.Once);
        _emailMock.Verify(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenHopeSchoolRepresentativeCreatedDirectly_CreatesWelcomeNotificationWithHopeSchoolRepLink()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");

        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>())).Callback<Notification>(n => notifications.Add(n));
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);

        // Act
        var result = await _handler.Handle(
            new CreateUserCommand("Rep Direct", "rep.direct@helix.com", "Secret@123", UserRole.HopeSchoolRepresentative),
            CancellationToken.None);

        // Assert
        Assert.Single(notifications);
        var notif = notifications[0];
        Assert.Equal("Chào mừng bạn đến với HELIX!", notif.Title);
        Assert.Equal("/hope-school-rep", notif.LinkUrl);
    }
}
